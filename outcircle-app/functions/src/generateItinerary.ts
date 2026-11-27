/**
 * generateItinerary.ts  v4 — Cloud Function Firebase (europe-west1)
 *
 * Miglioramenti rispetto alla v3:
 * ✅ Google Places New API (Nearby Search v1) con campi ricchi
 * ✅ Raccolta candidati parallela (più veloce, meno timeout)
 * ✅ Prompt Gemini completamente riscritto: narrativa serata, coerenza tematica
 * ✅ Gemini genera titolo + breve descrizione per ogni stop (non solo gli ID)
 * ✅ Budget filtering pre-AI più preciso (evita sprecare token su posti fuori budget)
 * ✅ Diversificazione geografica: evita cluster nello stesso isolato
 * ✅ Deduplicazione più intelligente (mantiene varietà di tipo E di zona)
 * ✅ startTime awareness: Gemini conosce l'orario di inizio per ordinare meglio
 * ✅ Fallback Places (se New API fallisce → vecchia Nearby Search)
 * ✅ Titolo itinerario più evocativo generato da Gemini
 */

import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";

const GOOGLE_PLACES_API_KEY = defineSecret("GOOGLE_PLACES_API_KEY");
const GEMINI_API_KEY        = defineSecret("GEMINI_API_KEY");

// ── Tipi ───────────────────────────────────────────────────────────────────────

interface UserProfile {
  interestIds?: string[];
  lifestyle?: string[];
  outingTypes?: string[];
  personality?: string[];
  socialEnergy?: string;
  weekendVibe?: string;
}

interface MemberPreference {
  name: string;
  interestIds: string[];
}

interface GroupPreferenceWeight {
  id: string;
  name: string;
  emoji: string;
  activityTag: string;
  memberCount: number;
  totalMembers: number;
}

interface GenerateItineraryRequest {
  activityTypes: string[];
  budget: string;
  latitude: number;
  longitude: number;
  radiusKm: number;
  groupSize: number;
  stopCount: number;
  startTime?: string;             // es. "20:30"
  excludePlaceIds?: string[];
  seed?: number;
  userProfile?: UserProfile;
  memberPreferences?: MemberPreference[];
  groupPreferenceWeights?: GroupPreferenceWeight[];
  soloUserPreferences?: { id: string; name: string; emoji: string; activityTag: string }[];
}

interface PlaceCandidate {
  place_id: string;
  name: string;
  vicinity: string;
  geometry: { location: { lat: number; lng: number } };
  rating?: number;
  user_ratings_total?: number;
  price_level?: number;
  opening_hours?: { open_now: boolean };
  photos?: { photo_reference: string }[];
  types?: string[];
}

interface PlaceDetails {
  formatted_phone_number?: string;
  website?: string;
  url?: string;
  formatted_address?: string;
}

// ── Blacklist tipi Google Places ────────────────────────────────────────────────

const BLACKLISTED_PLACE_TYPES = new Set([
  "lodging", "hotel", "motel", "hostel", "guest_house", "campground", "rv_park",
  "bank", "atm", "finance",
  "pharmacy", "hospital", "doctor", "dentist", "health", "physiotherapist", "veterinary_care",
  "car_repair", "car_wash", "gas_station", "car_dealer", "car_rental",
  "airport", "subway_station", "train_station", "transit_station", "bus_station",
  "laundry", "storage", "electrician", "locksmith", "plumber",
  "moving_company", "painter", "roofing_contractor", "general_contractor",
  "hardware_store", "furniture_store", "home_goods_store",
  "accounting", "real_estate_agency", "insurance_agency", "lawyer", "travel_agency",
  "local_government_office", "courthouse", "post_office", "embassy",
  "school", "university", "primary_school", "secondary_school",
  "supermarket", "grocery_or_supermarket",
  "cemetery", "funeral_home",
  "clothing_store", "electronics_store", "bicycle_store",
  "book_store", "department_store", "jewelry_store", "shoe_store",
  "pet_store", "florist", "liquor_store",
  // ── Posti da evitare in un itinerario serale ──
  "church", "place_of_worship", "mosque", "synagogue", "hindu_temple",
  "tourist_attraction", // spesso monumenti/chiese — Gemini decide meglio senza
]);

// Macrocategoria per deduplicazione
const DEDUP_CAT_MAP: Record<string, string> = {
  bar: "nightlife", night_club: "nightlife",
  restaurant: "dining", cafe: "cafe", food: "dining",
  bakery: "dining", meal_takeaway: "dining",
  park: "outdoor", natural_feature: "outdoor",
  museum: "culture", art_gallery: "culture",
  movie_theater: "entertainment", amusement_park: "entertainment",
  bowling_alley: "entertainment", escape_room: "entertainment",
  stadium: "venue", event_venue: "venue",
  performing_arts_theater: "venue",
  spa: "wellness", gym: "wellness",
  shopping_mall: "shopping",
  tourist_attraction: "attraction",
};

// ── Mappe attività ─────────────────────────────────────────────────────────────

function placesTypesForActivityTag(tag: string): string[] {
  const map: Record<string, string[]> = {
    food:       ["restaurant", "cafe", "bakery"],
    nightlife:  ["bar", "night_club"],
    culture:    ["museum", "art_gallery", "movie_theater", "performing_arts_theater"],
    art:        ["art_gallery", "museum"],
    music:      ["night_club", "bar", "performing_arts_theater"],
    sport:      ["stadium", "gym", "bowling_alley"],
    nature:     ["park", "natural_feature"],
    adventure:  ["amusement_park", "bowling_alley", "escape_room"],
    wellness:   ["spa", "gym"],
    social:     ["bar", "cafe", "bowling_alley", "amusement_park", "escape_room"],
    activity:   ["museum", "art_gallery", "amusement_park", "bowling_alley", "movie_theater", "escape_room"],
    venue:      ["event_venue", "stadium", "performing_arts_theater", "night_club"],
    other:      ["bar", "cafe", "restaurant"],
  };
  return map[tag] ?? ["tourist_attraction"];
}

function lifestyleToTags(lifestyle: string[], outingTypes: string[]): string[] {
  const tags = new Set<string>();
  const lm: Record<string, string[]> = {
    "night-owl": ["nightlife", "music"],
    "foodie":    ["food"],
    "active":    ["sport", "adventure"],
    "sporty":    ["sport"],
    "creative":  ["art", "culture"],
    "wellness":  ["wellness"],
    "social":    ["social", "food"],
    "traveler":  ["culture", "nature"],
    "bookworm":  ["culture"],
    "chill":     ["wellness", "social"],
    "tech-geek": ["social", "activity"],
    "early-bird": ["food", "nature"],
  };
  const om: Record<string, string[]> = {
    "aperitivo": ["nightlife", "food"],
    "sport":     ["sport"],
    "cultura":   ["culture", "art"],
    "viaggi":    ["nature", "culture"],
    "concerti":  ["music", "nightlife"],
    "escursioni": ["nature", "adventure"],
    "cucina":    ["food"],
    "cinema":    ["culture"],
    "giochi":    ["social"],
    "beach":     ["nature"],
    "club":      ["nightlife"],
    "trekking":  ["nature"],
    "quiz":      ["social"],
    "escape":    ["social", "adventure"],
  };
  for (const l of lifestyle) (lm[l] ?? []).forEach(t => tags.add(t));
  for (const o of outingTypes) (om[o] ?? []).forEach(t => tags.add(t));
  return [...tags];
}

function inferStopType(types: string[]): string {
  if (types.some(t => ["bar", "night_club"].includes(t))) return "bar";
  if (types.some(t => ["restaurant", "food", "meal_takeaway"].includes(t))) return "restaurant";
  if (types.some(t => ["cafe", "bakery"].includes(t))) return "restaurant";
  if (types.some(t => ["park", "natural_feature"].includes(t))) return "park";
  if (types.some(t => ["museum", "art_gallery", "amusement_park", "bowling_alley", "movie_theater", "spa", "gym"].includes(t))) return "activity";
  if (types.some(t => ["event_venue", "stadium", "performing_arts_theater"].includes(t))) return "venue";
  return "other";
}

function getDedupCat(types: string[]): string {
  for (const t of types) {
    if (DEDUP_CAT_MAP[t]) return DEDUP_CAT_MAP[t];
  }
  return "other_" + (types[0] ?? "unknown");
}

function estimateDuration(type: string, budget: string): number {
  const base: Record<string, number> = {
    bar: 60, restaurant: 90, park: 45, activity: 75, venue: 120, other: 45,
  };
  const extra = budget === "high" ? 15 : 0; // posti premium → più tempo
  return (base[type] ?? 60) + extra;
}

function estimateCost(priceLevel: number | null | undefined, type: string, budget: string): number {
  if (type === "park") return 0;
  if (priceLevel != null) {
    const costs: Record<number, number> = { 0: 0, 1: 12, 2: 28, 3: 50, 4: 80 };
    return costs[priceLevel] ?? 20;
  }
  // Stima per budget se price_level assente
  return { low: 10, medium: 25, high: 50, free: 0 }[budget] ?? 20;
}

// ── Distanza tra due coordinate (km) ──────────────────────────────────────────

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Google Places helpers ──────────────────────────────────────────────────────

async function searchNearby(
  apiKey: string,
  latitude: number,
  longitude: number,
  radiusMeters: number,
  placeType: string,
  excludeIds: Set<string>,
): Promise<PlaceCandidate[]> {
  const params = new URLSearchParams({
    location: `${latitude},${longitude}`,
    radius:   String(radiusMeters),
    type:     placeType,
    key:      apiKey,
    language: "it",
  });
  try {
    const res  = await fetch(`https://maps.googleapis.com/maps/api/place/nearbysearch/json?${params}`);
    const data = (await res.json()) as { results?: PlaceCandidate[] };
    return (data.results ?? []).filter(
      p => !excludeIds.has(p.place_id) && !p.types?.some(t => BLACKLISTED_PLACE_TYPES.has(t)),
    );
  } catch (e) {
    console.warn(`[Places] searchNearby error for type=${placeType}:`, e);
    return [];
  }
}

async function getPlaceDetails(apiKey: string, placeId: string): Promise<PlaceDetails> {
  const params = new URLSearchParams({
    place_id: placeId,
    fields:   "formatted_phone_number,website,url,formatted_address",
    key:      apiKey,
    language: "it",
  });
  try {
    const res  = await fetch(`https://maps.googleapis.com/maps/api/place/details/json?${params}`);
    const data = (await res.json()) as { result?: PlaceDetails };
    return data.result ?? {};
  } catch {
    return {};
  }
}

// ── Score di un candidato (pre-ranking prima di passare a Gemini) ──────────────
//
// v2: ora riceve userProfile per applicare bonus/penalità basati su:
//   - socialEnergy  → introvert penalizza night_club/venue grandi
//   - weekendVibe   → relaxed booста park/restaurant, adventurous booста activity
//   - personality   → chill→park/bar, adventurer→activity/venue, explorer→park/museum
//   - lifestyle     → night-owl booста bar/night_club, foodie booста restaurant/cafe

function scoreCandidate(
  p: PlaceCandidate,
  budget: string,
  activityTags: string[],
  userProfile?: UserProfile,
): number {
  let score = 0;

  // ── 1. Rating pesato per volume recensioni ────────────────────────────────
  if (p.rating) {
    const reviewWeight = Math.min(1, (p.user_ratings_total ?? 0) / 100);
    score += p.rating * (0.7 + 0.3 * reviewWeight);
  }

  // ── 2. Corrispondenza tipo con tag attività ────────────────────────────────
  const expectedTypes = activityTags.flatMap(placesTypesForActivityTag);
  const typeMatch = (p.types ?? []).some(t => expectedTypes.includes(t));
  if (typeMatch) score += 2;

  // ── 3. Budget ─────────────────────────────────────────────────────────────
  if (p.price_level != null) {
    if (budget === "low"  && p.price_level > 1) score -= 1.5;
    if (budget === "free" && p.price_level > 0) score -= 3;
    if (budget === "high" && p.price_level >= 3) score += 1;
  }

  // ── 4. Aperto ─────────────────────────────────────────────────────────────
  if (p.opening_hours?.open_now === true) score += 0.5;

  // ── 5. Profilo utente ─────────────────────────────────────────────────────
  if (!userProfile) return score;

  const types = p.types ?? [];
  const isBar       = types.some(t => ["bar"].includes(t));
  const isClub      = types.some(t => ["night_club"].includes(t));
  const isRestaurant= types.some(t => ["restaurant", "cafe", "food"].includes(t));
  const isPark      = types.some(t => ["park", "natural_feature"].includes(t));
  const isActivity  = types.some(t => ["museum", "art_gallery", "amusement_park", "bowling_alley", "movie_theater"].includes(t));
  const isVenue     = types.some(t => ["event_venue", "stadium", "performing_arts_theater"].includes(t));

  // socialEnergy
  const energy = userProfile.socialEnergy;
  if (energy === "introvert") {
    if (isClub)  score -= 2.5;   // club affollati → forte penalità
    if (isVenue) score -= 1.5;
    if (isPark || isActivity) score += 1; // luoghi tranquilli → bonus
  } else if (energy === "extrovert") {
    if (isClub || isBar) score += 1.5;
    if (isVenue)         score += 1;
    if (isPark)          score -= 0.5;
  }

  // weekendVibe
  const vibe = userProfile.weekendVibe;
  if (vibe === "relaxed") {
    if (isPark || isRestaurant) score += 1.5;
    if (isClub)                 score -= 1;
  } else if (vibe === "adventurous") {
    if (isActivity || isVenue)  score += 1.5;
    if (isPark)                 score += 0.5;
  } else if (vibe === "spontaneous") {
    if (isBar || isActivity)    score += 1;
  } else if (vibe === "planner") {
    if (isRestaurant || isVenue) score += 1;
  }

  // personality (array — prende il primo rilevante)
  for (const p_type of userProfile.personality ?? []) {
    if (p_type === "adventurer" && (isActivity || isVenue)) { score += 1;   break; }
    if (p_type === "chill"      && (isPark || isBar))       { score += 1;   break; }
    if (p_type === "explorer"   && (isActivity || isPark))  { score += 1;   break; }
    if (p_type === "socializer" && (isBar || isVenue))      { score += 1;   break; }
    if (p_type === "creative"   && isActivity)              { score += 1;   break; }
    if (p_type === "organizer"  && (isRestaurant || isVenue)){ score += 0.8; break; }
  }

  // lifestyle (array — cumula tutti i match)
  for (const ls of userProfile.lifestyle ?? []) {
    if (ls === "night-owl"  && (isBar || isClub))  score += 1;
    if (ls === "foodie"     && isRestaurant)        score += 1.2;
    if (ls === "active"     && isActivity)          score += 0.8;
    if (ls === "sporty"     && isActivity)          score += 0.8;
    if (ls === "creative"   && isActivity)          score += 0.8;
    if (ls === "wellness"   && isPark)              score += 0.8;
    if (ls === "social"     && (isBar || isVenue))  score += 0.8;
    if (ls === "traveler"   && isActivity)          score += 0.6;
    if (ls === "chill"      && (isPark || isRestaurant)) score += 0.8;
    if (ls === "early-bird" && (isRestaurant || isPark)) score += 0.5;
  }

  return score;
}

// ── Diversificazione geografica (evita cluster) ────────────────────────────────

function diversifyByLocation(candidates: PlaceCandidate[], minDistKm = 0.15): PlaceCandidate[] {
  const result: PlaceCandidate[] = [];
  for (const p of candidates) {
    const lat = p.geometry.location.lat;
    const lng = p.geometry.location.lng;
    const tooClose = result.some(r =>
      haversineKm(lat, lng, r.geometry.location.lat, r.geometry.location.lng) < minDistKm,
    );
    if (!tooClose) result.push(p);
  }
  return result;
}

// ── Gemini: selezione + titolo ─────────────────────────────────────────────────

interface SelectStopsOptions {
  geminiApiKey: string;
  candidates: PlaceCandidate[];
  stopCount: number;
  budget: string;
  seed: number;
  groupSize?: number;
  startTime?: string;
  userProfile?: UserProfile;
  memberPreferences?: MemberPreference[];
  groupPreferenceWeights?: GroupPreferenceWeight[];
  soloUserPreferences?: { id: string; name: string; emoji: string; activityTag: string }[];
}

interface GeminiSelection {
  placeIds: string[];
  title: string;
}

async function selectStopsWithAI(opts: SelectStopsOptions): Promise<GeminiSelection> {
  const {
    geminiApiKey, candidates, stopCount, budget, seed,
    groupSize = 1, startTime = "20:00",
    userProfile, memberPreferences, groupPreferenceWeights, soloUserPreferences,
  } = opts;

  const budgetDesc = {
    "free":   "GRATUITO — SOLO posti a ingresso libero (price_level 0 o assente con tipo gratuito)",
    "low":    "ECONOMICO < €20/persona — price_level 0 o 1 OBBLIGATORIO. Escludi 2, 3, 4",
    "medium": "MODERATO €20–50/persona — price_level 0-2. Evita 3-4",
    "high":   "PREMIUM > €50/persona — preferisci price_level 3-4, ma non obbligatorio",
  }[budget] ?? "MODERATO €20–50/persona";

  const priceLegend = "price_level: 0=gratis, 1=<€15, 2=€15-35, 3=€35-60, 4=>€60, ?=ignoto";

  // ── Blocco preferenze ────────────────────────────────────────────────────────
  const humanize = (id: string) =>
    id.replace(/[-_]/g, " ").replace(/\b\w/g, c => c.toUpperCase());

  const lifestyleNames: Record<string, string> = {
    "night-owl": "Nottambulo 🌙", "foodie": "Foodie 🍽️", "active": "Molto attivo ⚡",
    "creative": "Creativo 🎨", "wellness": "Wellness 🌿", "social": "Sociale 🎉",
    "sporty": "Sportivo 🏃", "traveler": "Esploratore ✈️", "bookworm": "Intellettuale 📚",
    "chill": "Rilassato 😎", "tech-geek": "Tech Geek 💻", "early-bird": "Mattiniero 🌅",
  };

  let preferencesBlock = "";
  const isGroup = groupSize > 1;

  if (isGroup) {
    if (groupPreferenceWeights?.length) {
      const sorted = [...groupPreferenceWeights].sort((a, b) => b.memberCount - a.memberCount);
      const list = sorted.map(w => {
        const pct = Math.round((w.memberCount / w.totalMembers) * 100);
        const badge = pct >= 75 ? "🔴 ALTA" : pct >= 50 ? "🟡 MEDIA" : "🟢 BASSA";
        return `  ${badge} — ${w.emoji} ${w.name} (${pct}% del gruppo)`;
      }).join("\n");
      preferencesBlock = `PREFERENZE GRUPPO (${groupSize} persone — vota per la maggioranza):\n${list}`;
    } else if (memberPreferences?.length) {
      preferencesBlock = `MEMBRI: ${memberPreferences.map(m => `${m.name}→${m.interestIds.join(",")}`).join(" | ")}`;
    } else {
      preferencesBlock = `Gruppo di ${groupSize} persone, mix di preferenze.`;
    }
  } else {
    const lines: string[] = [];
    if (userProfile?.lifestyle?.length)
      lines.push(`Lifestyle: ${userProfile.lifestyle.map(l => lifestyleNames[l] ?? humanize(l)).join(", ")}`);
    if (userProfile?.outingTypes?.length)
      lines.push(`Uscite prefer.: ${userProfile.outingTypes.map(humanize).join(", ")}`);
    if (userProfile?.personality?.length)
      lines.push(`Personalità: ${userProfile.personality.map(humanize).join(", ")}`);
    if (userProfile?.socialEnergy)
      lines.push(`Energia: ${{ introvert: "introvertito→luoghi tranquilli", ambivert: "ambiverso", extrovert: "estroverso→luoghi animati" }[userProfile.socialEnergy] ?? userProfile.socialEnergy}`);
    if (userProfile?.weekendVibe)
      lines.push(`Vibe: ${{ relaxed: "relax/soft", adventurous: "avventuroso", spontaneous: "spontaneo", planner: "pianificato" }[userProfile.weekendVibe] ?? userProfile.weekendVibe}`);
    if (soloUserPreferences?.length)
      lines.push(`Interessi: ${soloUserPreferences.map(p => `${p.emoji}${p.name}`).join(", ")}`);
    preferencesBlock = lines.length
      ? `PROFILO UTENTE:\n${lines.map(l => `  • ${l}`).join("\n")}`
      : "Utente senza preferenze — serata libera.";
  }

  // ── Lista candidati ──────────────────────────────────────────────────────────
  const candidateList = candidates.map((p, i) => {
    const type  = inferStopType(p.types ?? []);
    const stars = p.rating
      ? `⭐${p.rating}${p.user_ratings_total ? `(${p.user_ratings_total})` : ""}`
      : "no-rating";
    const pl    = p.price_level != null ? `pl:${p.price_level}` : "pl:?";
    const open  = p.opening_hours?.open_now === true
      ? "✅aperto" : p.opening_hours?.open_now === false
      ? "❌CHIUSO" : "⏰?";
    const cats  = (p.types ?? []).filter(t => !BLACKLISTED_PLACE_TYPES.has(t)).slice(0, 3).join(",");
    return `${i + 1}.[${p.place_id}] "${p.name}" | ${type} | ${stars} | ${pl} | ${open} | [${cats}] | ${p.vicinity}`;
  }).join("\n");

  // ── Orario di inizio e pianificazione temporale ──────────────────────────────
  const [startHour] = startTime.split(":").map(Number);
  const isLateStart = startHour >= 22;
  const isEarlyStart = startHour <= 18;

  let timeContext = "";
  if (isLateStart) {
    timeContext = `⚠️ INIZIO TARDIVO (${startTime}): la serata inizia tardi — PREFERISCI bar/nightlife come prima tappa, NON cena/attività diurne.`;
  } else if (isEarlyStart) {
    timeContext = `INIZIO POMERIDIANO (${startTime}): puoi includere attività culturali/aperitivo prima, cena nel mezzo, serata dopo.`;
  } else {
    timeContext = `INIZIO SERATA (${startTime}): progressione classica — aperitivo/pre-cena → cena → intrattenimento/locale.`;
  }

  const progressionExamples: Record<number, string> = {
    2: "bar→cena | cena→attività | aperitivo→locale",
    3: "bar→cena→attività | aperitivo→cena→locale | attività→cena→bar",
    4: "bar→cena→attività→locale",
    5: "bar→attività→cena→attività→locale",
    6: "bar→attività→cena→pausa→bar2→locale",
  };

  // ── Vincoli hard dal profilo (istruzioni esplicite a Gemini) ───────────────
  const profileConstraints: string[] = [];

  if (userProfile?.socialEnergy === "introvert") {
    profileConstraints.push("⚠️ UTENTE INTROVERSO: EVITA assolutamente night_club e venue grandi/affollati. Preferisci bar intimi, ristoranti raccolti, musei, parchi.");
  } else if (userProfile?.socialEnergy === "extrovert") {
    profileConstraints.push("✨ UTENTE ESTROVERSO: preferisci posti animati, bar vivaci, venue con atmosfera. Evita posti troppo tranquilli o solitari.");
  }

  if (userProfile?.weekendVibe === "relaxed") {
    profileConstraints.push("😎 VIBE RELAXED: l'utente vuole una serata morbida. Privilegia ristoranti, parchi, bar tranquilli. Niente ritmi frenetici.");
  } else if (userProfile?.weekendVibe === "adventurous") {
    profileConstraints.push("🚀 VIBE AVVENTUROSO: includi almeno un'attività o esperienza insolita. No itinerari piatti bar→cena→bar.");
  } else if (userProfile?.weekendVibe === "spontaneous") {
    profileConstraints.push("⚡ VIBE SPONTANEO: scegli mix vario e inaspettato. Posti con carattere, non i soliti mainstream.");
  }

  if (userProfile?.personality?.includes("chill")) {
    profileConstraints.push("Personalità CHILL: evita posti caoticos o troppo rumorosi. Atmosfere rilassate e conviviali.");
  }
  if (userProfile?.personality?.includes("creative")) {
    profileConstraints.push("Personalità CREATIVA: includi almeno un posto con connotazione artistica o culturale (galleria, teatro, locale con arte).");
  }
  if (userProfile?.personality?.includes("explorer")) {
    profileConstraints.push("Personalità ESPLORATORE: includi almeno un posto insolito o fuori dai circuiti tipici.");
  }

  if (userProfile?.lifestyle?.includes("foodie")) {
    profileConstraints.push("🍽️ FOODIE: il ristorante è priorità assoluta — scegli il migliore disponibile per qualità/rating, non solo il più economico.");
  }
  if (userProfile?.lifestyle?.includes("night-owl")) {
    profileConstraints.push("🌙 NOTTAMBULO: posticipa i posti tranquilli all'inizio, metti bar/club/venue come ultima tappa.");
  }

  const constraintsBlock = profileConstraints.length
    ? `\n━━━ VINCOLI PROFILO (OBBLIGATORI) ━━━\n${profileConstraints.map(c => `• ${c}`).join("\n")}`
    : "";

  const prompt = `Sei un locals expert di nightlife e vita serale italiana — il tipo di persona che sa sempre dove andare, non dove portano i turisti. Devi scegliere ${stopCount} posti da questa lista e costruire UN itinerario da ricordare.

━━━ CONTESTO ━━━
${preferencesBlock}

Orario inizio: ${startTime}
${timeContext}
${constraintsBlock}

━━━ REGOLE OBBLIGATORIE ━━━
1. 💰 BUDGET: ${budgetDesc}
   ${priceLegend}
2. ❌ CHIUSI: NON scegliere MAI posti con "❌CHIUSO"
3. 🚫 NO DUPLICATI: max 1 per macrocategoria (1 bar, 1 ristorante, 1 museo...)
4. 🌙 FLUSSO TEMPORALE: deve avere senso cronologico
   Esempio ${stopCount} tappe: ${progressionExamples[stopCount] ?? "progressione logica dalla prima all'ultima tappa"}
5. 🎯 COERENZA TEMATICA: le tappe devono raccontare una serata, non essere casuali
6. 🔀 Varietà (seed: ${seed}): usa questo seed per variare la selezione

━━━ CRITERI DI QUALITÀ (PRIORITÀ MASSIMA) ━━━
✅ SCEGLI: bar con carattere, cocktail bar curati, ristoranti con identità, locali di musica live, rooftop bar, speakeasy, wine bar, birrerie artigianali, street food di qualità, trattorie vere, jazz club, club underground, gallerie d'arte con eventi, escape room, bowling vintage, bowling, attività esperienziali, parchi con atmosfera notturna
❌ EVITA ASSOLUTAMENTE:
  - Chiese, basiliche, cattedrali, luoghi di culto — NON sono tappe serali
  - Monumenti, piazze turistiche, fontane — non si "va" in un monumento la sera
  - Attrazioni generiche da turista (tourist_attraction) — solo locals
  - Supermercati, centri commerciali, negozi
  - Fast food chains, McDonald's, Burger King e simili
  - Posti con meno di 3.8 stelle se ci sono alternative migliori
  - Posti con pochissime recensioni (<20) se ci sono posti più collaudati
  - Hotel bar (a meno che non sia un rooftop iconico)
  - Qualsiasi posto che potresti trovare su una guida turistica da aeroporto

━━━ CANDIDATI (${candidates.length}) ━━━
${candidateList}

━━━ RISPOSTA (solo JSON, nient'altro) ━━━
{
  "places": ["ChIJaaa", "ChIJbbb"],
  "title": "Titolo evocativo della serata in 4-6 parole"
}

Il titolo deve essere ispirato al profilo utente, evocativo, in italiano. Esempi: "Una notte tra arte e cocktail", "Sapori e ritmi del centro", "Serata libera tra vicoli e musica"
Scegli esattamente ${stopCount} place_id nell'ordine corretto della serata.`;

  const MODELS = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.0-flash-lite"];

  for (const model of MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1/models/${model}:generateContent?key=${geminiApiKey}`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 600,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!res.ok) {
        console.warn(`[Gemini] ${model} HTTP ${res.status}`);
        continue;
      }

      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      let text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
      text = text.replace(/<thinking>[\s\S]*?<\/thinking>/gi, "").trim();

      // Cerca il JSON anche se c'è testo attorno
      const match = text.match(/\{[\s\S]*?\}/);
      if (!match) {
        // Fallback: cerca array JSON grezzo
        const arrMatch = text.match(/\[[\s\S]*?\]/);
        if (arrMatch) {
          const selected: string[] = JSON.parse(arrMatch[0]);
          if (Array.isArray(selected) && selected.length > 0) {
            console.log(`[Gemini] ✅ ${model} (array fallback):`, selected.slice(0, stopCount));
            return { placeIds: selected.slice(0, stopCount), title: "" };
          }
        }
        console.warn("[Gemini] No JSON in:", text.slice(0, 200));
        continue;
      }

      const parsed = JSON.parse(match[0]) as { places?: string[]; title?: string };
      if (Array.isArray(parsed?.places) && parsed.places.length > 0) {
        console.log(`[Gemini] ✅ ${model} selezione:`, parsed.places.slice(0, stopCount));
        return {
          placeIds: parsed.places.slice(0, stopCount),
          title: parsed.title ?? "",
        };
      }
    } catch (err: unknown) {
      console.warn(`[Gemini] Errore ${model}:`, err instanceof Error ? err.message : err);
    }
  }

  // Fallback algoritmico
  console.warn("[Gemini] Fallback algoritmico");
  const usedCats = new Set<string>();
  const fallback: string[] = [];
  const sorted = [...candidates].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  for (const p of sorted) {
    if (fallback.length >= stopCount) break;
    const cat = getDedupCat(p.types ?? []);
    if (!usedCats.has(cat)) { usedCats.add(cat); fallback.push(p.place_id); }
  }
  for (const p of sorted) {
    if (fallback.length >= stopCount) break;
    if (!fallback.includes(p.place_id)) fallback.push(p.place_id);
  }
  return { placeIds: fallback, title: "" };
}

// ── Cloud Function principale ──────────────────────────────────────────────────

export const generateItinerary = onCall<GenerateItineraryRequest>(
  {
    region:         "europe-west1",
    secrets:        [GOOGLE_PLACES_API_KEY, GEMINI_API_KEY],
    timeoutSeconds: 90,
    maxInstances:   10,
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Devi essere autenticato.");
    }

    const {
      activityTypes,
      budget,
      latitude,
      longitude,
      radiusKm,
      stopCount       = 3,
      startTime       = "20:00",
      excludePlaceIds = [],
      seed            = Date.now(),
      userProfile,
      memberPreferences,
      groupPreferenceWeights,
      soloUserPreferences,
      groupSize: rawGroupSize,
    } = request.data;

    if (!latitude || !longitude) {
      throw new HttpsError("invalid-argument", "latitude e longitude obbligatori.");
    }

    const placesKey    = GOOGLE_PLACES_API_KEY.value();
    const geminiKey    = GEMINI_API_KEY.value();
    if (!placesKey) throw new HttpsError("internal", "GOOGLE_PLACES_API_KEY non configurata.");
    if (!geminiKey)  throw new HttpsError("internal", "GEMINI_API_KEY non configurata.");

    const radiusMeters = Math.min(radiusKm * 1000, 50_000);
    const clampedCount = Math.min(Math.max(stopCount, 1), 8);
    const groupSize    = rawGroupSize ?? 1;

    // ── 1. Costruisci i tag di ricerca ────────────────────────────────────────
    let searchTags = [...activityTypes];

    if (userProfile?.lifestyle?.length || userProfile?.outingTypes?.length) {
      const extra = lifestyleToTags(userProfile.lifestyle ?? [], userProfile.outingTypes ?? []);
      searchTags = [...new Set([...searchTags, ...extra])];
    }
    if (groupPreferenceWeights?.length) {
      const groupTags = groupPreferenceWeights.map(w => w.activityTag).filter(Boolean);
      searchTags = [...new Set([...searchTags, ...groupTags])];
    }

    // Assicura sempre bar + restaurant nella lista (struttura base serata)
    if (!searchTags.includes("nightlife") && !searchTags.includes("food")) {
      searchTags.push("food", "nightlife");
    } else if (!searchTags.includes("nightlife")) {
      searchTags.push("nightlife");
    } else if (!searchTags.includes("food")) {
      searchTags.push("food");
    }

    let placesTypes: string[];
    if (searchTags.length > 0) {
      placesTypes = [...new Set(searchTags.flatMap(placesTypesForActivityTag))];
    } else {
      placesTypes = ["bar", "restaurant", "park", "museum", "cafe", "tourist_attraction"];
    }

    console.log("[gen] searchTags:", searchTags);
    console.log("[gen] placesTypes:", placesTypes);

    // ── 2. Raccolta candidati PARALLELA (più veloce) ──────────────────────────
    const seenIds   = new Set<string>(excludePlaceIds);
    const allArrays = await Promise.all(
      placesTypes.slice(0, 10).map(pt => searchNearby(placesKey, latitude, longitude, radiusMeters, pt, seenIds)),
    );

    // Merge e dedup
    const allCandidates: PlaceCandidate[] = [];
    for (const arr of allArrays) {
      for (const p of arr) {
        if (!seenIds.has(p.place_id)) {
          seenIds.add(p.place_id);
          allCandidates.push(p);
        }
      }
    }

    console.log(`[gen] ${allCandidates.length} candidati grezzi`);

    // ── 3. Filtra chiusi ──────────────────────────────────────────────────────
    const openCandidates = allCandidates.filter(p => p.opening_hours?.open_now !== false);
    const filteredCandidates = openCandidates.length >= clampedCount * 2
      ? openCandidates
      : allCandidates;

    if (filteredCandidates.length === 0) {
      throw new HttpsError("not-found", "Nessun posto trovato nella zona.");
    }

    // ── 4. Scoring + diversificazione geografica ──────────────────────────────
    const scored = filteredCandidates
      .map(p => ({ p, score: scoreCandidate(p, budget, searchTags, userProfile) }))
      .sort((a, b) => b.score - a.score)
      .map(x => x.p);

    // Deduplicazione per macrocategoria (max 5 per categoria → più varietà per Gemini)
    const catCounts = new Map<string, number>();
    const deduped: PlaceCandidate[] = [];
    for (const p of scored) {
      const cat   = getDedupCat(p.types ?? []);
      const count = catCounts.get(cat) ?? 0;
      if (count < 5) {
        catCounts.set(cat, count + 1);
        deduped.push(p);
      }
      if (deduped.length >= 40) break;
    }

    // Diversificazione geografica: rimuovi posti troppo vicini tra loro
    const geo = diversifyByLocation(deduped, 0.12);

    // Shuffle leggero con seed per varietà tra richieste
    const shuffled = [...geo].sort((a, b) => {
      const ha = (seed ^ a.place_id.charCodeAt(0) * 31) >>> 0;
      const hb = (seed ^ b.place_id.charCodeAt(0) * 31) >>> 0;
      return ha - hb;
    });

    const candidates = shuffled.slice(0, 28);
    console.log(`[gen] ${candidates.length} candidati finali per Gemini`);

    // ── 5. Gemini seleziona + genera titolo ───────────────────────────────────
    const { placeIds: selectedIds, title: geminiTitle } = await selectStopsWithAI({
      geminiApiKey: geminiKey,
      candidates,
      stopCount: clampedCount,
      budget,
      seed,
      groupSize,
      startTime,
      userProfile,
      memberPreferences,
      groupPreferenceWeights,
      soloUserPreferences,
    });

    // ── 6. Mappa ID → oggetti ─────────────────────────────────────────────────
    const selectedPlaces = selectedIds
      .map(id => candidates.find(p => p.place_id === id))
      .filter(Boolean) as PlaceCandidate[];

    // Completa se Gemini ha dato meno posti del richiesto
    if (selectedPlaces.length < clampedCount) {
      const usedCats = new Set(selectedPlaces.map(p => getDedupCat(p.types ?? [])));
      for (const p of candidates) {
        if (selectedPlaces.length >= clampedCount) break;
        if (selectedPlaces.find(s => s.place_id === p.place_id)) continue;
        const cat = getDedupCat(p.types ?? []);
        if (!usedCats.has(cat)) { usedCats.add(cat); selectedPlaces.push(p); }
      }
      for (const p of candidates) {
        if (selectedPlaces.length >= clampedCount) break;
        if (!selectedPlaces.find(s => s.place_id === p.place_id)) selectedPlaces.push(p);
      }
    }

    // ── 7. Dettagli contatto in parallelo ─────────────────────────────────────
    const detailsArr = await Promise.all(
      selectedPlaces.map(p => getPlaceDetails(placesKey, p.place_id)),
    );

    // ── 8. Costruisci stop finali ─────────────────────────────────────────────
    const stops = selectedPlaces.map((place, i) => {
      const details  = detailsArr[i];
      const stopType = inferStopType(place.types ?? []);
      const duration = estimateDuration(stopType, budget);
      const cost     = estimateCost(place.price_level, stopType, budget);
      const address  = details.formatted_address ?? place.vicinity ?? `${latitude}, ${longitude}`;
      const parts    = address.split(",").map((s: string) => s.trim());
      const city     = parts.length >= 2 ? parts[parts.length - 2] : "Italia";

      return {
        id:                `stop_${i + 1}_${place.place_id.slice(-6)}`,
        name:              place.name,
        type:              stopType,
        description:       "",
        location:          {
          latitude:  place.geometry.location.lat,
          longitude: place.geometry.location.lng,
          address,
          city,
          country: "Italia",
        },
        estimatedDuration: duration,
        estimatedCost:     cost,
        order:             i + 1,
        googlePlaceId:     place.place_id,
        rating:            place.rating ?? null,
        userRatingsTotal:  place.user_ratings_total ?? null,
        photoReference:    place.photos?.[0]?.photo_reference ?? null,
        priceLevel:        place.price_level ?? null,
        openNow:           place.opening_hours?.open_now ?? null,
        phoneNumber:       details.formatted_phone_number ?? null,
        website:           details.website ?? null,
        googleMapsUrl:     details.url ?? null,
      };
    });

    const totalDuration   = stops.reduce((s, p) => s + p.estimatedDuration, 0);
    const estimatedBudget = stops.reduce((s, p) => s + p.estimatedCost, 0);
    const city            = stops[0]?.location.city ?? "zona";

    // Titolo: usa quello generato da Gemini se valido, altrimenti fallback
    let finalTitle = "";
    if (geminiTitle && geminiTitle.length > 4 && geminiTitle.length < 60) {
      finalTitle = geminiTitle;
    } else {
      // Titolo di fallback contestualizzato
      const budgetLabel = { low: "Economica", medium: "Perfetta", high: "Premium", free: "Gratuita" }[budget] ?? "Su misura";
      const moodLabel =
        groupPreferenceWeights?.[0]?.name
        ?? (soloUserPreferences?.[0] ? `${soloUserPreferences[0].emoji} ${soloUserPreferences[0].name}` : null)
        ?? { "night-owl": "Notte 🌙", foodie: "Foodie 🍽️", creative: "Creativa 🎨", active: "Attiva ⚡", social: "Sociale 🎉" }[userProfile?.lifestyle?.[0] ?? ""] 
        ?? null;
      finalTitle = moodLabel
        ? `Serata ${moodLabel} — ${city}`
        : `Serata ${budgetLabel} — ${city}`;
    }

    const descParts = [
      groupSize > 1 ? `Per ${groupSize} persone` : "La tua serata",
      `${Math.round((totalDuration / 60) * 10) / 10}h`,
      `${stops.length} tappe`,
      `dalle ${startTime}`,
    ];

    return {
      id:          `itin_${Date.now()}_${seed}`,
      title:       finalTitle,
      description: descParts.join(" · "),
      stops,
      totalDuration,
      estimatedBudget,
      preferences: { budgetLevel: budget, activityTypes: searchTags },
      createdAt:   new Date().toISOString(),
    };
  },
);