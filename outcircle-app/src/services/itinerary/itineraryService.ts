// src/services/itinerary/itineraryService.ts
// v3 — Semantic Profile Scoring
//
// Novità rispetto alla v2:
//  • buildUserSemanticProfile()  — traduce il profilo utente in un vettore di tag pesati
//  • scoreStopForUser()          — score multi-segnale che usa il profilo semantico
//  • postProcessItinerary()      — ora riceve il profilo e lo usa nel re-ranking finale
//  • Retrocompatibile: senza userProfile il comportamento è identico alla v2

import { getFunctions, httpsCallable } from "firebase/functions";
import { app } from "@services/firebase/config";
import type { Itinerary, ItineraryStop, ItineraryPreferences } from "@types";

const functions = getFunctions(app, "europe-west1");

// ─── Tipi pubblici ────────────────────────────────────────────────────────────

export interface UserProfile {
  interestIds?: string[];   // es. ['cocktails', 'jazz', 'sushi']
  lifestyle?: string[];     // es. ['night-owl', 'foodie']
  outingTypes?: string[];   // es. ['aperitivo', 'club', 'cinema']
  personality?: string[];   // es. ['adventurer', 'socializer']
  socialEnergy?: string;    // 'introvert' | 'ambivert' | 'extrovert'
  weekendVibe?: string;     // 'relaxed' | 'adventurous' | 'spontaneous' | 'planner'
}

export interface MemberPreference {
  name: string;
  interestIds: string[];
}

export interface GroupPreferenceWeight {
  id: string;
  name: string;
  emoji: string;
  activityTag: string;
  memberCount: number;
  totalMembers: number;
}

// Profilo semantico derivato: mappa tag → peso (0..N)
// Costruito una volta sola per itinerario, riusato per ogni tappa.
export interface SemanticProfile {
  tagWeights: Record<string, number>;
  preferredActivityTags: Set<string>;
  preferredOutingTypes: Set<string>;
  preferredStopTypes: Set<string>;
  isNightOwl: boolean;
  socialEnergy: "introvert" | "ambivert" | "extrovert";
}

interface RemoteStop {
  id: string;
  name: string;
  type: ItineraryStop["type"];
  description: string;
  location: {
    latitude: number;
    longitude: number;
    address: string;
    city: string;
    country: string;
  };
  estimatedDuration: number;
  estimatedCost: number;
  order: number;
  googlePlaceId: string;
  rating: number | null;
  userRatingsTotal?: number | null;
  photoReference: string | null;
  priceLevel: number | null;
  openNow: boolean | null;
  phoneNumber?: string | null;
  website?: string | null;
  googleMapsUrl?: string | null;
}

interface RemoteItinerary {
  id: string;
  title: string;
  description: string;
  stops: RemoteStop[];
  totalDuration: number;
  estimatedBudget: number;
  preferences: { budgetLevel: string; activityTypes: string[] };
  createdAt: string;
}

// ─── Mappe semantiche statiche ────────────────────────────────────────────────
// Derivate da preferencesService.DEFAULT_PREFERENCES

const INTEREST_TAGS: Record<string, string[]> = {
  aperitivo:    ['sociale', 'serale'],
  pizza:        ['informale', 'economico'],
  cucina:       ['creativo', 'intimo'],
  wine:         ['raffinato', 'serale'],
  cocktails:    ['notturno', 'sociale'],
  street_food:  ['economico', 'informale'],
  brunch:       ['weekend', 'mattina'],
  sushi:        ['cena', 'trendy'],
  vegano:       ['healthy', 'etico'],
  caffe:        ['mattina', 'rilassato'],
  birra:        ['informale', 'serale'],
  gelato:       ['estate', 'passeggiata'],
  calcio:       ['squadra', 'competitivo'],
  palestra:     ['indoor', 'quotidiano'],
  running:      ['outdoor', 'libero'],
  yoga:         ['relax', 'mentale'],
  tennis:       ['coppia', 'competitivo'],
  basket:       ['squadra', 'energico'],
  nuoto:        ['outdoor', 'indoor'],
  ciclismo:     ['outdoor', 'avventura'],
  trekking:     ['natura', 'avventura'],
  pilates:      ['benessere', 'indoor'],
  climbing:     ['avventura', 'sfida'],
  paddle:       ['trendy', 'sociale'],
  surf:         ['mare', 'estate'],
  danza:        ['artistico', 'sociale'],
  beach_volley: ['estate', 'squadra'],
  boxe:         ['intenso', 'sfida'],
  musei:        ['intellettuale', 'serio'],
  arte_contemp: ['trendy', 'intellettuale'],
  teatro:       ['serale', 'elegante'],
  cinema:       ['serale', 'sociale'],
  fotografia:   ['creativo', 'outdoor'],
  letteratura:  ['intellettuale', 'tranquillo'],
  street_art:   ['urban', 'creativo'],
  architettura: ['intellettuale', 'visivo'],
  design:       ['creativo', 'visivo'],
  poesia:       ['creativo', 'intimo'],
  concerti:     ['energico', 'serale'],
  club:         ['notturno', 'energico'],
  jazz:         ['raffinato', 'serale'],
  classica:     ['elegante', 'intellettuale'],
  pop_indie:    ['trendy', 'sociale'],
  rap_hiphop:   ['urban', 'energico'],
  electronic:   ['notturno', 'tecnologico'],
  folk:         ['autentico', 'intimo'],
  karaoke:      ['divertente', 'sociale'],
  festival:     ['estate', 'avventura'],
  montagna:     ['avventura', 'fisico'],
  mare:         ['estate', 'relax'],
  parchi:       ['relax', 'urbano'],
  camping:      ['avventura', 'notturno'],
  kayak:        ['avventura', 'acqua'],
  picnic:       ['rilassato', 'sociale'],
  birdwatch:    ['tranquillo', 'niche'],
  orto:         ['manuale', 'paziente'],
  gaming:       ['casa', 'online'],
  board_games:  ['gruppo', 'strategia'],
  tech:         ['intellettuale', 'futuro'],
  vr:           ['innovativo', 'niche'],
  esports:      ['competitivo', 'online'],
  podcast:      ['intellettuale', 'passivo'],
  hackathon:    ['intenso', 'creativo'],
  viaggi_eu:    ['avventura', 'culturale'],
  viaggi_mondo: ['avventura', 'avanzato'],
  weekend_out:  ['facile', 'frequente'],
  backpack:     ['avventura', 'economico'],
  road_trip:    ['libertà', 'avventura'],
  crociere:     ['comfort', 'sociale'],
  spa:          ['relax', 'cura'],
  meditazione:  ['mentale', 'tranquillo'],
  massaggi:     ['relax', 'fisico'],
  olistico:     ['spirituale', 'alternativo'],
  mindfulness:  ['mentale', 'tranquillo'],
  stand_up:     ['divertente', 'serale'],
  escape_room:  ['sfida', 'gruppo'],
  quiz_night:   ['competitivo', 'sociale'],
  mercatini:    ['casual', 'diurno'],
  bowling:      ['divertente', 'gruppo'],
  karting:      ['competitivo', 'adrenalina'],
  volontariato: ['altruista', 'significativo'],
  lingue:       ['intellettuale', 'internazionale'],
  house_party:  ['intimo', 'informale'],
  networking:   ['professionale', 'crescita'],
};

const INTEREST_ACTIVITY_TAG: Record<string, string> = {
  aperitivo: 'food',      pizza: 'food',        cucina: 'social',    wine: 'food',
  cocktails: 'nightlife', street_food: 'food',  brunch: 'food',      sushi: 'food',
  vegano: 'wellness',     caffe: 'social',       birra: 'nightlife',  gelato: 'social',
  calcio: 'sport',        palestra: 'sport',     running: 'sport',    yoga: 'wellness',
  tennis: 'sport',        basket: 'sport',       nuoto: 'sport',      ciclismo: 'nature',
  trekking: 'nature',     pilates: 'wellness',   climbing: 'adventure', paddle: 'sport',
  surf: 'adventure',      danza: 'social',       beach_volley: 'sport', boxe: 'sport',
  musei: 'culture',       arte_contemp: 'art',   teatro: 'culture',   cinema: 'culture',
  fotografia: 'art',      letteratura: 'culture',street_art: 'art',   architettura: 'culture',
  design: 'art',          poesia: 'culture',     concerti: 'music',   club: 'nightlife',
  jazz: 'music',          classica: 'culture',   pop_indie: 'music',  rap_hiphop: 'music',
  electronic: 'nightlife',folk: 'music',         karaoke: 'social',   festival: 'music',
  montagna: 'nature',     mare: 'nature',        parchi: 'nature',    camping: 'adventure',
  kayak: 'adventure',     picnic: 'social',      birdwatch: 'nature', orto: 'wellness',
  gaming: 'social',       board_games: 'social', tech: 'culture',     vr: 'adventure',
  esports: 'sport',       podcast: 'culture',    hackathon: 'social',
  viaggi_eu: 'adventure', viaggi_mondo: 'adventure', weekend_out: 'adventure',
  backpack: 'adventure',  road_trip: 'adventure', crociere: 'social',
  spa: 'wellness',        meditazione: 'wellness', massaggi: 'wellness',
  olistico: 'wellness',   mindfulness: 'wellness',
  stand_up: 'social',     escape_room: 'social', quiz_night: 'social',
  mercatini: 'culture',   bowling: 'social',     karting: 'adventure',
  volontariato: 'social', lingue: 'social',      house_party: 'social', networking: 'social',
};

const LIFESTYLE_TAGS: Record<string, string[]> = {
  'active':     ['energico', 'fisico', 'outdoor'],
  'chill':      ['relax', 'tranquillo', 'rilassato'],
  'foodie':     ['cena', 'raffinato', 'informale'],
  'traveler':   ['avventura', 'culturale'],
  'creative':   ['creativo', 'artistico', 'visivo'],
  'night-owl':  ['notturno', 'serale', 'energico'],
  'early-bird': ['mattina', 'diurno', 'rilassato'],
  'bookworm':   ['intellettuale', 'tranquillo', 'intimo'],
  'sporty':     ['fisico', 'energico', 'competitivo'],
  'social':     ['sociale', 'gruppo', 'divertente'],
  'wellness':   ['relax', 'benessere', 'mentale'],
  'tech-geek':  ['innovativo', 'tecnologico', 'intellettuale'],
};

const PERSONALITY_STOP_TYPES: Record<string, string[]> = {
  adventurer: ['activity', 'venue'],
  socializer: ['bar', 'venue', 'restaurant'],
  explorer:   ['activity', 'park', 'other'],
  chill:      ['restaurant', 'park', 'bar'],
  organizer:  ['restaurant', 'venue'],
  creative:   ['activity', 'venue', 'park'],
};

const VIBES_STOP_TYPES: Record<string, string[]> = {
  relaxed:     ['restaurant', 'park', 'bar'],
  adventurous: ['activity', 'venue', 'other'],
  spontaneous: ['bar', 'activity', 'other'],
  planner:     ['restaurant', 'venue', 'activity'],
};

const STOP_TYPE_TAGS: Record<string, string[]> = {
  bar:        ['serale', 'notturno', 'sociale', 'informale'],
  restaurant: ['cena', 'raffinato', 'sociale'],
  activity:   ['avventura', 'sfida', 'gruppo', 'energico', 'divertente'],
  park:       ['relax', 'outdoor', 'natura', 'rilassato', 'passeggiata'],
  venue:      ['serale', 'notturno', 'elegante', 'trendy', 'energico'],
  other:      ['sociale', 'urbano'],
};

const STOP_TYPE_TO_ACTIVITY_TAG: Record<string, string> = {
  bar:        'nightlife',
  restaurant: 'food',
  activity:   'social',
  park:       'nature',
  venue:      'nightlife',
  other:      'social',
};

// ─── Profilo semantico ────────────────────────────────────────────────────────

export function buildUserSemanticProfile(profile: UserProfile): SemanticProfile {
  const tagWeights: Record<string, number> = {};
  const addTag = (tag: string, w: number) => { tagWeights[tag] = (tagWeights[tag] ?? 0) + w; };

  // Interessi → tag (peso 2)
  for (const id of profile.interestIds ?? []) {
    INTEREST_TAGS[id]?.forEach(t => addTag(t, 2));
  }
  // Lifestyle → tag (peso 1.5)
  for (const ls of profile.lifestyle ?? []) {
    LIFESTYLE_TAGS[ls]?.forEach(t => addTag(t, 1.5));
  }
  // outingTypes → tag (peso 1)
  for (const ot of profile.outingTypes ?? []) {
    INTEREST_TAGS[ot]?.forEach(t => addTag(t, 1));
  }

  const preferredActivityTags = new Set<string>();
  for (const id of [...(profile.interestIds ?? []), ...(profile.outingTypes ?? [])]) {
    const tag = INTEREST_ACTIVITY_TAG[id];
    if (tag) preferredActivityTags.add(tag);
  }

  const preferredOutingTypes = new Set(profile.outingTypes ?? []);

  const preferredStopTypes = new Set<string>();
  for (const p of profile.personality ?? []) {
    PERSONALITY_STOP_TYPES[p]?.forEach(t => preferredStopTypes.add(t));
  }
  if (profile.weekendVibe) {
    VIBES_STOP_TYPES[profile.weekendVibe]?.forEach(t => preferredStopTypes.add(t));
  }

  const isNightOwl =
    (profile.lifestyle ?? []).includes('night-owl') ||
    (profile.outingTypes ?? []).some(t => ['club', 'cocktails', 'birra', 'electronic'].includes(t));

  const socialEnergy: SemanticProfile["socialEnergy"] =
    profile.socialEnergy === 'introvert' ? 'introvert' :
    profile.socialEnergy === 'extrovert' ? 'extrovert' : 'ambivert';

  return { tagWeights, preferredActivityTags, preferredOutingTypes, preferredStopTypes, isNightOwl, socialEnergy };
}

// ─── Scoring tappa ────────────────────────────────────────────────────────────

/**
 * Score 0–100 per una tappa rispetto al profilo semantico dell'utente.
 *
 * Distribuzione punti:
 *   35  affinità semantica tag (profilo ↔ tipo tappa)
 *   20  match tipo tappa con personalità/weekendVibe
 *   15  activity tag match
 *   15  rating Google (+ volume recensioni)
 *   10  openNow
 *    5  coerenza budget
 */
export function scoreStopForUser(
  stop: ItineraryStop,
  profile: SemanticProfile,
  budgetLevel: "low" | "medium" | "high",
): number {
  const s = stop as any;
  let score = 0;

  // 1. Affinità semantica (35 punti)
  const stopTags = STOP_TYPE_TAGS[stop.type] ?? [];
  const totalTagWeight = Object.values(profile.tagWeights).reduce((a, b) => a + b, 0) || 1;
  let tagMatch = 0;
  for (const tag of stopTags) {
    if (profile.tagWeights[tag]) tagMatch += profile.tagWeights[tag];
  }
  // ×4: una tappa copre ~4 tag su un profilo che tipicamente ne ha molti di più
  score += Math.min(35, (tagMatch / totalTagWeight) * 35 * 4);

  // 2. Tipo tappa (20 punti)
  if (profile.preferredStopTypes.has(stop.type)) score += 20;

  // Bonus outingType → stopType diretto
  const outingToStop: Record<string, string> = {
    aperitivo: 'bar', club: 'venue', cinema: 'activity',
    concerti: 'venue', escape: 'activity', bowling: 'activity',
    cultura: 'activity', sport: 'activity',
  };
  for (const ot of profile.preferredOutingTypes) {
    if (outingToStop[ot] === stop.type) { score += 8; break; }
  }

  // socialEnergy: introvert penalizza venue grandi
  if (profile.socialEnergy === 'introvert' && stop.type === 'venue') score -= 10;
  if (profile.socialEnergy === 'extrovert' && stop.type === 'park')  score -= 5;

  // 3. Activity tag (15 punti)
  const actTag = STOP_TYPE_TO_ACTIVITY_TAG[stop.type];
  if (actTag && profile.preferredActivityTags.has(actTag)) score += 15;

  // 4. Rating (15 punti + 5 bonus volume)
  const rating = s.rating ?? 3.5;
  score += ((rating - 1) / 4) * 15;
  const reviews = Math.min(s.userRatingsTotal ?? 0, 500);
  score += (reviews / 500) * 5;

  // 5. openNow (10 punti)
  if (s.openNow === true)  score += 10;
  if (s.openNow === false) score -= 8;

  // 6. Budget (5 punti)
  const priceMap: Record<string, number> = { low: 1, medium: 2, high: 3 };
  const targetPrice = priceMap[budgetLevel] ?? 2;
  const priceLevel  = s.priceLevel ?? targetPrice;
  score += (1 - Math.abs(priceLevel - targetPrice) / 3) * 5;

  return Math.max(0, score);
}

// ─── Tempo / arrivo ───────────────────────────────────────────────────────────

function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + (m || 0);
}

function minutesToTimeString(totalMinutes: number): string {
  const clamped = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function assignArrivalTimes(stops: ItineraryStop[], startTime: string): ItineraryStop[] {
  const TRANSIT = 10;
  let cursor = parseTimeToMinutes(startTime);
  return stops.map((stop, idx) => {
    const arrival = cursor;
    const result = { ...stop, estimatedArrivalTime: minutesToTimeString(arrival) } as any;
    cursor += stop.estimatedDuration + TRANSIT;
    return result;
  });
}

// ─── Ordinamento narrativo + score utente ─────────────────────────────────────

const NARRATIVE_ORDER: Record<string, number> = {
  park: 1, bar: 2, restaurant: 3, activity: 4, venue: 5, other: 6,
};

function sortStopsNarratively(
  stops: ItineraryStop[],
  startTimeMinutes: number,
  profile?: SemanticProfile,
  budgetLevel: "low" | "medium" | "high" = "medium",
): ItineraryStop[] {
  const skipEarlyBar = startTimeMinutes >= 21 * 60 || (profile?.isNightOwl ?? false);

  return [...stops]
    .sort((a, b) => {
      let aOrder = NARRATIVE_ORDER[a.type] ?? 6;
      let bOrder = NARRATIVE_ORDER[b.type] ?? 6;

      if (skipEarlyBar) {
        if (a.type === "bar" && b.type !== "bar") return 1;
        if (b.type === "bar" && a.type !== "bar") return -1;
      }

      if (aOrder !== bOrder) return aOrder - bOrder;

      // Stesso slot: vince la tappa con score utente più alto
      if (profile) {
        return scoreStopForUser(b, profile, budgetLevel) -
               scoreStopForUser(a, profile, budgetLevel);
      }
      return 0;
    })
    .map((s, i) => ({ ...s, order: i + 1 }));
}

// ─── Geo-ottimizzazione ───────────────────────────────────────────────────────

function haversineDistance(a: ItineraryStop, b: ItineraryStop): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.location.latitude - a.location.latitude);
  const dLon = toRad(b.location.longitude - a.location.longitude);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.location.latitude)) *
      Math.cos(toRad(b.location.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function nearestNeighborSort(stops: ItineraryStop[], startFrom: ItineraryStop): ItineraryStop[] {
  const result: ItineraryStop[] = [];
  const remaining = [...stops];
  let current = startFrom;
  while (remaining.length > 0) {
    let ni = 0;
    let minD = haversineDistance(current, remaining[0]);
    for (let i = 1; i < remaining.length; i++) {
      const d = haversineDistance(current, remaining[i]);
      if (d < minD) { minD = d; ni = i; }
    }
    result.push(remaining[ni]);
    current = remaining[ni];
    remaining.splice(ni, 1);
  }
  return result;
}

function optimizeRouteWithinGroups(stops: ItineraryStop[]): ItineraryStop[] {
  if (stops.length <= 2) return stops;
  const groups: ItineraryStop[][] = [];
  let cur: ItineraryStop[] = [stops[0]];
  for (let i = 1; i < stops.length; i++) {
    const prev = NARRATIVE_ORDER[stops[i - 1].type] ?? 6;
    const next = NARRATIVE_ORDER[stops[i].type] ?? 6;
    if (next === prev) { cur.push(stops[i]); }
    else { groups.push(cur); cur = [stops[i]]; }
  }
  groups.push(cur);
  const result: ItineraryStop[] = [];
  for (const g of groups) {
    if (g.length <= 1) { result.push(...g); continue; }
    const sp = result.length > 0 ? result[result.length - 1] : g[0];
    result.push(...nearestNeighborSort(g, sp));
  }
  return result.map((s, i) => ({ ...s, order: i + 1 }));
}

// ─── Post-processing ──────────────────────────────────────────────────────────

function postProcessItinerary(
  stops: ItineraryStop[],
  startTime: string,
  profile?: SemanticProfile,
  budgetLevel: "low" | "medium" | "high" = "medium",
): ItineraryStop[] {
  if (stops.length === 0) return stops;
  const startMins = parseTimeToMinutes(startTime);
  const narrated    = sortStopsNarratively(stops, startMins, profile, budgetLevel);
  const geoOpt      = optimizeRouteWithinGroups(narrated);
  return assignArrivalTimes(geoOpt, startTime);
}

// ─── Servizio ─────────────────────────────────────────────────────────────────

export class ItineraryService {

  static async generateItinerary(
    preferences: ItineraryPreferences,
    userId: string,
    radiusKm: number = 5,
    userLocation?: { latitude: number; longitude: number },
    excludePlaceIds?: string[],
    groupPreferenceWeights?: GroupPreferenceWeight[],
    soloUserPreferences?: { id: string; name: string; emoji: string; activityTag: string }[],
    memberPreferences?: MemberPreference[],
    userProfile?: UserProfile,
  ): Promise<Itinerary> {

    const center = userLocation
      ?? (preferences.location
        ? { latitude: preferences.location.latitude, longitude: preferences.location.longitude }
        : { latitude: 40.8518, longitude: 14.2681 });

    const stopCount   = (preferences as any).stopCount ?? 3;
    const startTime   = preferences.startTime ?? "20:00";
    const budgetLevel = (preferences.budget ?? "medium") as "low" | "medium" | "high";

    const generateFn = httpsCallable<any, RemoteItinerary>(functions, "generateItinerary");

    const result = await generateFn({
      activityTypes:   preferences.activityTypes,
      budget:          preferences.budget,
      latitude:        center.latitude,
      longitude:       center.longitude,
      radiusKm:        Math.max(1, radiusKm),
      groupSize:       preferences.groupSize ?? 1,
      stopCount,
      startTime,
      excludePlaceIds: excludePlaceIds ?? [],
      seed:            Math.floor(Math.random() * 1_000_000),
      ...(groupPreferenceWeights?.length && { groupPreferenceWeights }),
      ...(soloUserPreferences?.length    && { soloUserPreferences }),
      ...(memberPreferences?.length      && { memberPreferences }),
      ...(userProfile                    && { userProfile }),
    });

    const data = result.data;

    // Profilo semantico — costruito UNA VOLTA, O(interessi)
    const semanticProfile = userProfile
      ? buildUserSemanticProfile(userProfile)
      : undefined;

    const rawStops: ItineraryStop[] = data.stops.map((s: RemoteStop): ItineraryStop => ({
      id:                s.id,
      name:              s.name,
      type:              s.type,
      description:       s.description,
      location:          s.location,
      estimatedDuration: s.estimatedDuration,
      estimatedCost:     s.estimatedCost,
      order:             s.order,
      ...(s.googlePlaceId     && { googlePlaceId:    s.googlePlaceId }),
      ...(s.rating            && { rating:           s.rating }),
      ...(s.userRatingsTotal  && { userRatingsTotal: s.userRatingsTotal }),
      ...(s.photoReference    && { photoReference:   s.photoReference }),
      ...(s.priceLevel != null && { priceLevel:      s.priceLevel }),
      ...(s.openNow    != null && { openNow:         s.openNow }),
      ...(s.phoneNumber  && { phoneNumber:   s.phoneNumber }),
      ...(s.website      && { website:       s.website }),
      ...(s.googleMapsUrl && { googleMapsUrl: s.googleMapsUrl }),
    } as any));

    const processedStops = postProcessItinerary(rawStops, startTime, semanticProfile, budgetLevel);

    const recalculatedBudget = processedStops.reduce(
      (sum, s) => sum + (s.estimatedCost ?? 0), 0,
    );

    return {
      id:          data.id,
      title:       data.title,
      description: data.description,
      stops:       processedStops,
      totalDuration:   data.totalDuration,
      estimatedBudget: recalculatedBudget > 0 ? recalculatedBudget : data.estimatedBudget,
      preferences: {
        budgetLevel:   data.preferences.budgetLevel as "low" | "medium" | "high",
        activityTypes: data.preferences.activityTypes,
        startTime,
      },
      createdAt:  new Date(data.createdAt),
      createdBy:  userId,
    };
  }

  static buildStopDescriptionPayload(
    stop: ItineraryStop,
    allStops: ItineraryStop[],
    userPreferences: string,
    budgetLevel?: string,
    groupSize?: number,
    startTime?: string,
    userProfile?: UserProfile,
  ) {
    const idx   = allStops.findIndex(s => s.id === stop.id);
    const total = allStops.length;
    const prev  = idx > 0         ? allStops[idx - 1] : null;
    const next  = idx < total - 1 ? allStops[idx + 1] : null;
    const s2    = stop as any;

    const narrativeRole: "opening" | "middle" | "finale" =
      idx === 0 ? "opening" : idx === total - 1 ? "finale" : "middle";

    const estimatedArrivalTime: string =
      s2.estimatedArrivalTime ?? (() => {
        const base = parseTimeToMinutes(startTime ?? "20:00");
        const offset = allStops.slice(0, idx).reduce((acc, s) => acc + s.estimatedDuration + 10, 0);
        return minutesToTimeString(base + offset);
      })();

    let userAffinityScore: number | undefined;
    if (userProfile) {
      const profile = buildUserSemanticProfile(userProfile);
      userAffinityScore = Math.round(
        scoreStopForUser(stop, profile, (budgetLevel ?? "medium") as "low" | "medium" | "high")
      );
    }

    return {
      stopName:             stop.name,
      stopType:             stop.type,
      address:              stop.location?.address,
      duration:             stop.estimatedDuration,
      cost:                 stop.estimatedCost,
      rating:               s2.rating ?? null,
      userRatingsTotal:     s2.userRatingsTotal ?? null,
      openNow:              s2.openNow ?? null,
      userPreferences,
      phoneNumber:          s2.phoneNumber ?? null,
      website:              s2.website ?? null,
      stopIndex:            idx,
      totalStops:           total,
      narrativeRole,
      estimatedArrivalTime,
      prevStopName:         prev?.name ?? undefined,
      prevStopType:         prev?.type ?? undefined,
      nextStopName:         next?.name ?? undefined,
      nextStopType:         next?.type ?? undefined,
      startTime:            startTime ?? "20:00",
      budgetLevel:          budgetLevel ?? "medium",
      groupSize:            groupSize ?? 1,
      userAffinityScore,
    };
  }

  static async getPlacePhotoUrl(photoReference: string, maxWidth = 600): Promise<string | null> {
    try {
      const fn = httpsCallable<{ photoReference: string; maxWidth: number }, { photoUrl: string }>(
        functions, "getPlacePhoto",
      );
      const res = await fn({ photoReference, maxWidth });
      return res.data.photoUrl ?? null;
    } catch { return null; }
  }

  /** Score affinità utente per una tappa (0–100). Usabile nell'UI per badge/indicatori. */
  static getStopAffinityScore(
    stop: ItineraryStop,
    userProfile: UserProfile,
    budgetLevel: "low" | "medium" | "high" = "medium",
  ): number {
    return Math.round(scoreStopForUser(buildUserSemanticProfile(userProfile), stop as any, budgetLevel));
  }

  static optimizeRoute(stops: ItineraryStop[]): ItineraryStop[] {
    if (stops.length <= 2) return stops;
    return [stops[0], ...nearestNeighborSort(stops.slice(1), stops[0])]
      .map((s, i) => ({ ...s, order: i + 1 }));
  }

  static computeArrivalTimes(stops: ItineraryStop[], startTime: string): string[] {
    return assignArrivalTimes(stops, startTime).map((s: any) => s.estimatedArrivalTime ?? startTime);
  }

  static distanceBetween(a: ItineraryStop, b: ItineraryStop): number {
    return haversineDistance(a, b);
  }
}

export type { RemoteStop, RemoteItinerary };