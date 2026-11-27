/**
 * generateStopDescription.ts  v3
 * Cloud Function Firebase (europe-west1)
 *
 * v3 rispetto alla v2:
 * ✅ AI completamente libera: nessuna frase iniziale forzata, nessun "tono" imposto
 * ✅ Il profilo utente viene passato come contesto informativo, non come vincolo stilistico
 * ✅ Rimosse tutte le istruzioni su "inizia con X" e "stile Y"
 * ✅ Mantenuti: contesto serata, dati reali, lunghezza calibrata, fallback locale
 */

import { onCall, HttpsError, CallableRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";

const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

interface StopDescriptionRequest {
  stopName: string;
  stopType: string;                // bar | restaurant | activity | park | venue | other
  address?: string;
  duration?: number;               // minuti
  cost?: number;
  rating?: number | null;
  userRatingsTotal?: number | null;
  openNow?: boolean | null;
  userPreferences?: string;        // testo libero degli interessi formattati
  phoneNumber?: string | null;
  website?: string | null;
  // Contesto serata
  stopIndex?: number;
  totalStops?: number;
  prevStopType?: string;
  prevStopName?: string;
  nextStopType?: string;
  nextStopName?: string;
  startTime?: string;
  budgetLevel?: string;
  groupSize?: number;
  mood?: string;
  narrativeRole?: string;          // "opening" | "middle" | "finale"
  estimatedArrivalTime?: string;
  // Profilo utente strutturato
  userProfile?: {
    lifestyle?: string[];
    personality?: string[];
    socialEnergy?: string;
    weekendVibe?: string;
    outingTypes?: string[];
  };
  userAffinityScore?: number;      // 0–100
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: { message?: string };
}

const TYPE_LABELS: Record<string, string> = {
  bar:        "bar/cocktail bar/locale per aperitivi",
  restaurant: "ristorante/trattoria",
  activity:   "attività/esperienza",
  park:       "parco/area verde",
  venue:      "venue/locale per eventi",
  other:      "luogo di interesse",
};

const POSITION_LABELS: Record<string, string> = {
  first:  "prima tappa della serata",
  middle: "tappa nel cuore della serata",
  last:   "ultima tappa della serata",
  solo:   "unica tappa",
};

function getPosition(index: number, total: number): string {
  if (total === 1) return "solo";
  if (index === 0) return "first";
  if (index === total - 1) return "last";
  return "middle";
}

const SENTENCE_TARGETS: Record<string, number> = {
  bar: 2, restaurant: 3, activity: 3, park: 2, venue: 3, other: 2,
};

/** Fallback locale in caso di errore AI totale */
function buildLocalFallback(
  stop: StopDescriptionRequest,
  prefs: string,
  seed: number,
): string {
  const { stopName, stopType, address, cost, rating, duration } = stop;

  const zone = (address ?? "").split(",")[0]?.trim() || "zona centrale";
  const isFree = cost === 0;
  const durLabel = duration && duration >= 60
    ? `${Math.round((duration / 60) * 10) / 10}h`
    : `${duration ?? 60}min`;
  const ratingStr = rating ? ` Con ${rating}/5 stelle su Google,` : "";

  const templates: Record<string, string[]> = {
    bar: [
      `${stopName} è uno di quei posti dove una serata può davvero decollare. Nell'aria vibra quell'energia tipica dei migliori bar, con cocktail curati e una clientela che sa come divertirsi.${ratingStr} prevedi circa ${durLabel} qui prima di proseguire.`,
      `Il banco di ${stopName} raccoglie storie ogni sera: locals abituali, facce nuove, conversazioni che nascono tra un drink e l'altro. ${isFree ? "L'ingresso è libero," : `A circa €${cost} a persona,`} è una tappa imperdibile per riscaldare la serata.`,
    ],
    restaurant: [
      `A ${stopName}, il cibo è il vero protagonista. La cucina lavora con ingredienti del territorio e ogni piatto racconta un piccolo capitolo di sapori locali.${ratingStr} calcola circa ${durLabel} per gustare tutto con calma.`,
      `${stopName} è il tipo di ristorante che ti fa dimenticare di guardare l'ora. L'atmosfera è giusta, il servizio attento, e i sapori lasciano il segno. ${isFree ? "Con accesso gratuito," : `Intorno a €${cost} a persona —`} un investimento che vale.`,
    ],
    activity: [
      `${stopName} è un'esperienza più che una tappa. Che tu ci venga per la prima volta o sia già stato, c'è sempre qualcosa di nuovo da scoprire.${ratingStr} metti in conto ${durLabel} per viverlo davvero.`,
      `Pochi posti come ${stopName} riescono a staccarti dalla routine con tanta efficacia. Un'attività che si adatta benissimo a chi ama ${prefs || "esperienze diverse"}.`,
    ],
    park: [
      `${stopName} è una delle poche oasi di calma che questa città riesce a offrire. Il rumore del traffico scompare, lasciando spazio a qualcosa di più lento e prezioso.${ratingStr} bastano ${durLabel} per ricaricarsi.`,
      `Sera o giorno, ${stopName} ha sempre un'atmosfera particolare. Le luci cambiano, le persone cambiano, ma quella sensazione di libertà rimane. Ingresso libero, naturalmente.`,
    ],
    venue: [
      `${stopName} è uno di quegli spazi che diventano qualcosa di diverso ogni sera. La scenografia è sempre la stessa, ma l'energia cambia con chi la abita.${ratingStr} prevedi ${durLabel} all'interno.`,
      `Entrare a ${stopName} significa entrare in una bolla fuori dal tempo. L'acustica, le luci, l'atmosfera — tutto concorre a creare qualcosa di speciale.`,
    ],
    other: [
      `${stopName} è una di quelle tappe che danno un sapore autentico alla serata. Non è per tutti, ma per chi apprezza ${prefs || "esperienze locali"}, è assolutamente da visitare.`,
      `A ${zone}, ${stopName} si è guadagnato una reputazione nel corso degli anni. ${ratingStr} una tappa che vale sicuramente i ${durLabel} del tuo tempo.`,
    ],
  };

  const arr = templates[stopType ?? "other"] ?? templates.other;
  return arr[seed % arr.length];
}

export const generateStopDescription = onCall(
  {
    region:         "europe-west1",
    secrets:        [GEMINI_API_KEY],
    timeoutSeconds: 45,
    maxInstances:   10,
  },
  async (request: CallableRequest<StopDescriptionRequest>) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Devi essere autenticato.");
    }

    const {
      stopName,
      stopType,
      address,
      cost,
      rating,
      userRatingsTotal,
      openNow,
      userPreferences,
      stopIndex = 0,
      totalStops = 1,
      prevStopType,
      prevStopName,
      nextStopType,
      nextStopName,
      startTime = "20:00",
      budgetLevel,
      groupSize = 1,
      narrativeRole,
      estimatedArrivalTime,
      userProfile,
      userAffinityScore,
    } = request.data;

    if (!stopName || !stopType) {
      throw new HttpsError("invalid-argument", "stopName e stopType sono obbligatori.");
    }

    const apiKey = GEMINI_API_KEY.value();
    if (!apiKey) {
      throw new HttpsError("internal", "GEMINI_API_KEY non configurata.");
    }

    const seed = stopName.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);

    // ── Lunghezza calibrata su affinità + tipo ─────────────────────────────
    const baseSentences = SENTENCE_TARGETS[stopType] ?? 2;
    const sentenceN = (userAffinityScore ?? 0) >= 75
      ? Math.min(baseSentences + 1, 4)
      : baseSentences;

    // ── Dati reali da integrare ─────────────────────────────────────────────
    const dataCtx: string[] = [];
    if (rating) {
      const reviewNote = userRatingsTotal && userRatingsTotal > 200
        ? ` (${userRatingsTotal} recensioni)` : "";
      dataCtx.push(`valutazione Google: ${rating}/5${reviewNote}`);
    }
    if (openNow === true)  dataCtx.push("aperto in questo momento");
    if (openNow === false) dataCtx.push("attualmente chiuso");
    if (cost === 0)        dataCtx.push("ingresso gratuito");
    else if (cost)         dataCtx.push(`costo stimato €${cost}/persona`);
    const dataLine = dataCtx.length ? `Dati reali: ${dataCtx.join(", ")}.` : "";

    // ── Posizione nella serata ──────────────────────────────────────────────
    const positionKey = narrativeRole === "opening" ? "first"
      : narrativeRole === "finale"  ? "last"
      : narrativeRole === "middle"  ? "middle"
      : getPosition(stopIndex, totalStops);
    const positionLabel = POSITION_LABELS[positionKey];

    // ── Contesto transizione ────────────────────────────────────────────────
    const transCtx: string[] = [];
    if (prevStopType) {
      const prevLabel = prevStopName ?? ({ bar: "un aperitivo", restaurant: "una cena", activity: "un'attività", park: "una passeggiata" }[prevStopType] ?? prevStopType);
      transCtx.push(`dopo ${prevLabel}`);
    }
    if (nextStopType) {
      const nextLabel = nextStopName ?? ({ bar: "un locale", restaurant: "la cena", activity: "un'attività", park: "una passeggiata" }[nextStopType] ?? nextStopType);
      transCtx.push(`prima di ${nextLabel}`);
    }
    const transLine = transCtx.length ? `Posizione in serata: ${transCtx.join(" e ")}.` : "";

    // ── Contesto utente (informativo, non prescrittivo) ─────────────────────
    const profileParts: string[] = [];
    if (userProfile?.lifestyle?.length)   profileParts.push(`lifestyle: ${userProfile.lifestyle.join(", ")}`);
    if (userProfile?.personality?.length) profileParts.push(`personalità: ${userProfile.personality.join(", ")}`);
    if (userProfile?.socialEnergy)        profileParts.push(`energia sociale: ${userProfile.socialEnergy}`);
    if (userProfile?.weekendVibe)         profileParts.push(`vibe weekend: ${userProfile.weekendVibe}`);
    const profileLine = profileParts.length ? `Profilo utente: ${profileParts.join(" · ")}.` : "";

    const affinityLine = userAffinityScore != null
      ? `Affinità utente con questo posto: ${userAffinityScore}/100.`
      : "";

    const groupCtx = groupSize > 1
      ? `Contesto: serata di gruppo (${groupSize} persone).`
      : "";

    const budgetCtx = budgetLevel
      ? `Budget serata: ${{ low: "economico", medium: "moderato", high: "premium", free: "gratuito" }[budgetLevel] ?? budgetLevel}.`
      : "";

    const timeCtx = estimatedArrivalTime
      ? `Arrivo stimato: ${estimatedArrivalTime} · Inizio serata: ${startTime}.`
      : `Orario inizio serata: ${startTime}.`;

    const typeLabel  = TYPE_LABELS[stopType] ?? stopType;
    const addressParts = (address ?? "").split(",").map((s: string) => s.trim());
    const cityHint   = addressParts.length >= 2 ? addressParts[addressParts.length - 2] : "";

    const prompt = `Sei un narratore italiano esperto di vita serale e cultura locale. Scrivi una descrizione breve e coinvolgente del posto indicato.

POSTO: "${stopName}" · ${typeLabel} · ${cityHint || address || "zona centrale"}
RUOLO IN SERATA: ${positionLabel}
${dataLine}
${transLine}
${groupCtx}
${budgetCtx}
${timeCtx}
${profileLine}
${affinityLine}
Interessi utente: ${userPreferences ?? "uscite serali, cibo, socializzare"}

ISTRUZIONI:
- Scrivi esattamente ${sentenceN} frasi complete (ognuna termina con punto o esclamativo)
- Usa dettagli sensoriali concreti: suoni, luci, odori, atmosfera — non aggettivi vuoti
- Integra naturalmente i dati reali (rating, prezzo, orario) se disponibili
- Adatta il tono al profilo e al contesto della serata, ma sei libero nello stile
- Non elencare servizi come un menu
- L'ultima frase deve creare aspettativa o invogliare ad andarci
- Scrivi in italiano fluido

Rispondi SOLO con le ${sentenceN} frasi. Nient'altro.`;

    const MODELS = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.0-flash-lite"];

    for (const model of MODELS) {
      const url = `https://generativelanguage.googleapis.com/v1/models/${model}:generateContent?key=${apiKey}`;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 1.2,
              topP: 0.97,
              maxOutputTokens: 8192,
            },
          }),
        });

        if (!res.ok) {
          const errBody = await res.json() as GeminiResponse;
          const errMsg  = errBody?.error?.message ?? `HTTP ${res.status}`;
          console.warn(`[Gemini] ${model} failed:`, errMsg);
          continue;
        }

        const data = await res.json() as GeminiResponse;
        let description = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";

        if (!description) {
          console.warn(`[Gemini] Empty response from ${model}`);
          continue;
        }

        // Rimuovi tag thinking di Gemini 2.5
        description = description.replace(/<thinking>[\s\S]*?<\/thinking>/gi, "").trim();
        if (!description) continue;

        // Assicura che finisca su punteggiatura finale
        const lastPunct = Math.max(
          description.lastIndexOf("."),
          description.lastIndexOf("!"),
          description.lastIndexOf("?"),
        );
        if (lastPunct > 0 && lastPunct < description.length - 1) {
          description = description.slice(0, lastPunct + 1).trim();
        }

        if (description.length < 40) {
          console.warn(`[Gemini] Too short from ${model}: "${description}"`);
          continue;
        }

        console.log(`[desc] ✅ ${model} → ${stopName} (${description.length} chars)`);
        return { description };

      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "errore sconosciuto";
        console.warn(`[Gemini] Fetch error on ${model}:`, message);
      }
    }

    // Fallback locale
    console.warn(`[desc] Tutti i modelli hanno fallito per "${stopName}", uso fallback locale`);
    const fallback = buildLocalFallback(request.data, userPreferences ?? "", seed);
    return { description: fallback };
  },
);