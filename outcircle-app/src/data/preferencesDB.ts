// ─────────────────────────────────────────────────────────────────────────────
// preferencesDB.ts  —  Database centralizzato di preferenze OutCircle
// Usato da: CreateGroupScreen, ItineraryGeneratorScreen, RegisterWizardScreen
// ─────────────────────────────────────────────────────────────────────────────

export interface PrefOption {
  id: string;
  name: string;
  emoji: string;
  category: string;
  activityTag?: string; // mappa verso le categorie del generatore itinerari
  tags?: string[];
}

export interface PrefCategory {
  id: string;
  name: string;
  emoji: string;
  color: string;
  options: PrefOption[];
}

// ─── CATEGORIE E OPZIONI ──────────────────────────────────────────────────────
export const PREFERENCES_DB: PrefCategory[] = [
  {
    id: 'food_drink',
    name: 'Food & Drink',
    emoji: '🍕',
    color: '#F59E0B',
    options: [
      { id: 'aperitivo',    name: 'Aperitivo',          emoji: '🍹', category: 'food_drink', activityTag: 'food',      tags: ['sociale','serale'] },
      { id: 'pizza',        name: 'Pizzeria',            emoji: '🍕', category: 'food_drink', activityTag: 'food',      tags: ['informale','economico'] },
      { id: 'cucina',       name: 'Cucinare insieme',   emoji: '👨‍🍳', category: 'food_drink', activityTag: 'social',    tags: ['creativo','intimo'] },
      { id: 'wine',         name: 'Wine Tasting',        emoji: '🍷', category: 'food_drink', activityTag: 'food',      tags: ['raffinato','serale'] },
      { id: 'cocktails',    name: 'Cocktail Bar',        emoji: '🍸', category: 'food_drink', activityTag: 'nightlife', tags: ['notturno','sociale'] },
      { id: 'street_food',  name: 'Street Food',         emoji: '🌮', category: 'food_drink', activityTag: 'food',      tags: ['economico','informale'] },
      { id: 'brunch',       name: 'Brunch',              emoji: '🥐', category: 'food_drink', activityTag: 'food',      tags: ['weekend','mattina'] },
      { id: 'sushi',        name: 'Sushi & Giapponese',  emoji: '🍣', category: 'food_drink', activityTag: 'food',      tags: ['cena','trendy'] },
      { id: 'vegano',       name: 'Vegan & Bio',         emoji: '🥗', category: 'food_drink', activityTag: 'wellness',  tags: ['healthy','etico'] },
      { id: 'caffe',        name: 'Caffè & Pasticceria', emoji: '☕', category: 'food_drink', activityTag: 'social',    tags: ['mattina','rilassato'] },
      { id: 'birra',        name: 'Craft Beer & Pub',    emoji: '🍺', category: 'food_drink', activityTag: 'nightlife', tags: ['informale','serale'] },
      { id: 'gelato',       name: 'Gelateria',           emoji: '🍦', category: 'food_drink', activityTag: 'social',    tags: ['estate','passeggiata'] },
    ],
  },
  {
    id: 'sport_fitness',
    name: 'Sport & Fitness',
    emoji: '⚽',
    color: '#3B82F6',
    options: [
      { id: 'calcio',       name: 'Calcio',              emoji: '⚽', category: 'sport_fitness', activityTag: 'sport',    tags: ['squadra','competitivo'] },
      { id: 'palestra',     name: 'Palestra',            emoji: '💪', category: 'sport_fitness', activityTag: 'sport',    tags: ['indoor','quotidiano'] },
      { id: 'running',      name: 'Running',             emoji: '🏃', category: 'sport_fitness', activityTag: 'sport',    tags: ['outdoor','libero'] },
      { id: 'yoga',         name: 'Yoga',                emoji: '🧘', category: 'sport_fitness', activityTag: 'wellness', tags: ['relax','mentale'] },
      { id: 'tennis',       name: 'Tennis',              emoji: '🎾', category: 'sport_fitness', activityTag: 'sport',    tags: ['coppia','competitivo'] },
      { id: 'basket',       name: 'Basket',              emoji: '🏀', category: 'sport_fitness', activityTag: 'sport',    tags: ['squadra','energico'] },
      { id: 'nuoto',        name: 'Nuoto',               emoji: '🏊', category: 'sport_fitness', activityTag: 'sport',    tags: ['outdoor','indoor'] },
      { id: 'ciclismo',     name: 'Ciclismo',            emoji: '🚴', category: 'sport_fitness', activityTag: 'nature',   tags: ['outdoor','avventura'] },
      { id: 'trekking',     name: 'Trekking',            emoji: '🥾', category: 'sport_fitness', activityTag: 'nature',   tags: ['natura','avventura'] },
      { id: 'pilates',      name: 'Pilates',             emoji: '🤸', category: 'sport_fitness', activityTag: 'wellness', tags: ['benessere','indoor'] },
      { id: 'climbing',     name: 'Arrampicata',         emoji: '🧗', category: 'sport_fitness', activityTag: 'adventure',tags: ['avventura','sfida'] },
      { id: 'paddle',       name: 'Padel',               emoji: '🏓', category: 'sport_fitness', activityTag: 'sport',    tags: ['trendy','sociale'] },
      { id: 'surf',         name: 'Surf & SUP',          emoji: '🏄', category: 'sport_fitness', activityTag: 'adventure',tags: ['mare','estate'] },
      { id: 'danza',        name: 'Danza & Ballo',       emoji: '💃', category: 'sport_fitness', activityTag: 'social',   tags: ['artistico','sociale'] },
      { id: 'beach_volley', name: 'Beach Volley',        emoji: '🏖️', category: 'sport_fitness', activityTag: 'sport',    tags: ['estate','squadra'] },
      { id: 'boxe',         name: 'Boxe & MMA',          emoji: '🥊', category: 'sport_fitness', activityTag: 'sport',    tags: ['intenso','sfida'] },
    ],
  },
  {
    id: 'arte_cultura',
    name: 'Arte & Cultura',
    emoji: '🎨',
    color: '#8B5CF6',
    options: [
      { id: 'musei',             name: 'Musei & Mostre',       emoji: '🏛️', category: 'arte_cultura', activityTag: 'culture', tags: ['intellettuale','serio'] },
      { id: 'arte_contemp',      name: 'Arte Contemporanea',   emoji: '🎨', category: 'arte_cultura', activityTag: 'art',     tags: ['trendy','intellettuale'] },
      { id: 'teatro',            name: 'Teatro',               emoji: '🎭', category: 'arte_cultura', activityTag: 'culture', tags: ['serale','elegante'] },
      { id: 'cinema',            name: 'Cinema',               emoji: '🎬', category: 'arte_cultura', activityTag: 'culture', tags: ['serale','sociale'] },
      { id: 'fotografia',        name: 'Fotografia',           emoji: '📸', category: 'arte_cultura', activityTag: 'art',     tags: ['creativo','outdoor'] },
      { id: 'letteratura',       name: 'Letteratura',          emoji: '📚', category: 'arte_cultura', activityTag: 'culture', tags: ['intellettuale','tranquillo'] },
      { id: 'street_art',        name: 'Street Art & Graffiti',emoji: '🖌️', category: 'arte_cultura', activityTag: 'art',     tags: ['urban','creativo'] },
      { id: 'architettura',      name: 'Architettura',         emoji: '🏗️', category: 'arte_cultura', activityTag: 'culture', tags: ['intellettuale','visivo'] },
      { id: 'design',            name: 'Design & Moda',        emoji: '✏️', category: 'arte_cultura', activityTag: 'art',     tags: ['creativo','visivo'] },
      { id: 'poesia',            name: 'Poesia & Spoken Word', emoji: '📝', category: 'arte_cultura', activityTag: 'culture', tags: ['creativo','intimo'] },
    ],
  },
  {
    id: 'musica',
    name: 'Musica',
    emoji: '🎵',
    color: '#EC4899',
    options: [
      { id: 'concerti',    name: 'Concerti Live',       emoji: '🎸', category: 'musica', activityTag: 'music',     tags: ['energico','serale'] },
      { id: 'club',        name: 'Club & Discoteca',    emoji: '🎧', category: 'musica', activityTag: 'nightlife', tags: ['notturno','energico'] },
      { id: 'jazz',        name: 'Jazz & Blues',        emoji: '🎷', category: 'musica', activityTag: 'music',     tags: ['raffinato','serale'] },
      { id: 'classica',    name: 'Musica Classica',     emoji: '🎻', category: 'musica', activityTag: 'culture',   tags: ['elegante','intellettuale'] },
      { id: 'pop_indie',   name: 'Pop & Indie',         emoji: '🎵', category: 'musica', activityTag: 'music',     tags: ['trendy','sociale'] },
      { id: 'rap_hiphop',  name: 'Rap & Hip Hop',       emoji: '🎤', category: 'musica', activityTag: 'music',     tags: ['urban','energico'] },
      { id: 'electronic',  name: 'Elettronica & Techno',emoji: '🎛️', category: 'musica', activityTag: 'nightlife', tags: ['notturno','tecnologico'] },
      { id: 'folk',        name: 'Folk & Acustico',     emoji: '🪕', category: 'musica', activityTag: 'music',     tags: ['autentico','intimo'] },
      { id: 'karaoke',     name: 'Karaoke',             emoji: '🎙️', category: 'musica', activityTag: 'social',    tags: ['divertente','sociale'] },
      { id: 'festival',    name: 'Festival Musicali',   emoji: '🎪', category: 'musica', activityTag: 'music',     tags: ['estate','avventura'] },
    ],
  },
  {
    id: 'natura_outdoor',
    name: 'Natura & Outdoor',
    emoji: '🌿',
    color: '#10B981',
    options: [
      { id: 'montagna',    name: 'Montagna',            emoji: '⛰️', category: 'natura_outdoor', activityTag: 'nature',   tags: ['avventura','fisico'] },
      { id: 'mare',        name: 'Mare & Spiaggia',     emoji: '🏖️', category: 'natura_outdoor', activityTag: 'nature',   tags: ['estate','relax'] },
      { id: 'parchi',      name: 'Parchi & Giardini',   emoji: '🌳', category: 'natura_outdoor', activityTag: 'nature',   tags: ['relax','urbano'] },
      { id: 'camping',     name: 'Camping',             emoji: '⛺', category: 'natura_outdoor', activityTag: 'adventure',tags: ['avventura','notturno'] },
      { id: 'kayak',       name: 'Kayak & Canoa',       emoji: '🛶', category: 'natura_outdoor', activityTag: 'adventure',tags: ['avventura','acqua'] },
      { id: 'picnic',      name: 'Picnic',              emoji: '🧺', category: 'natura_outdoor', activityTag: 'social',   tags: ['rilassato','sociale'] },
      { id: 'birdwatch',   name: 'Birdwatching',        emoji: '🦜', category: 'natura_outdoor', activityTag: 'nature',   tags: ['tranquillo','niche'] },
      { id: 'orto',        name: 'Orto & Giardinaggio', emoji: '🌱', category: 'natura_outdoor', activityTag: 'wellness', tags: ['manuale','paziente'] },
    ],
  },
  {
    id: 'tech_gaming',
    name: 'Tech & Gaming',
    emoji: '💻',
    color: '#6366F1',
    options: [
      { id: 'gaming',      name: 'Gaming',              emoji: '🎮', category: 'tech_gaming', activityTag: 'social',   tags: ['casa','online'] },
      { id: 'board_games', name: 'Board Games',         emoji: '🎲', category: 'tech_gaming', activityTag: 'social',   tags: ['gruppo','strategia'] },
      { id: 'tech',        name: 'Tech & Startup',      emoji: '💻', category: 'tech_gaming', activityTag: 'culture',  tags: ['intellettuale','futuro'] },
      { id: 'vr',          name: 'VR & Realtà Aumentata',emoji: '🥽',category: 'tech_gaming', activityTag: 'adventure',tags: ['innovativo','niche'] },
      { id: 'esports',     name: 'Esports',             emoji: '🏆', category: 'tech_gaming', activityTag: 'sport',    tags: ['competitivo','online'] },
      { id: 'podcast',     name: 'Podcast & Talk',      emoji: '🎙️', category: 'tech_gaming', activityTag: 'culture',  tags: ['intellettuale','passivo'] },
      { id: 'hackathon',   name: 'Hackathon',           emoji: '⚡', category: 'tech_gaming', activityTag: 'social',   tags: ['intenso','creativo'] },
    ],
  },
  {
    id: 'viaggi',
    name: 'Viaggi & Avventura',
    emoji: '✈️',
    color: '#F97316',
    options: [
      { id: 'viaggi_eu',   name: 'Viaggi in Europa',    emoji: '🇪🇺', category: 'viaggi', activityTag: 'adventure', tags: ['avventura','culturale'] },
      { id: 'viaggi_mondo',name: 'Giro del Mondo',      emoji: '🌍', category: 'viaggi', activityTag: 'adventure', tags: ['avventura','avanzato'] },
      { id: 'weekend_out', name: 'Weekend Fuori Porta', emoji: '🚗', category: 'viaggi', activityTag: 'adventure', tags: ['facile','frequente'] },
      { id: 'backpack',    name: 'Backpacking',         emoji: '🎒', category: 'viaggi', activityTag: 'adventure', tags: ['avventura','economico'] },
      { id: 'road_trip',   name: 'Road Trip',           emoji: '🛣️', category: 'viaggi', activityTag: 'adventure', tags: ['libertà','avventura'] },
      { id: 'crociere',    name: 'Crociere',            emoji: '🚢', category: 'viaggi', activityTag: 'social',    tags: ['comfort','sociale'] },
    ],
  },
  {
    id: 'benessere',
    name: 'Benessere & Relax',
    emoji: '🧘',
    color: '#14B8A6',
    options: [
      { id: 'spa',         name: 'Spa & Sauna',         emoji: '♨️', category: 'benessere', activityTag: 'wellness', tags: ['relax','cura'] },
      { id: 'meditazione', name: 'Meditazione',         emoji: '🧘', category: 'benessere', activityTag: 'wellness', tags: ['mentale','tranquillo'] },
      { id: 'massaggi',    name: 'Massaggi',            emoji: '💆', category: 'benessere', activityTag: 'wellness', tags: ['relax','fisico'] },
      { id: 'olistico',    name: 'Benessere Olistico',  emoji: '🌸', category: 'benessere', activityTag: 'wellness', tags: ['spirituale','alternativo'] },
      { id: 'mindfulness', name: 'Mindfulness',         emoji: '🍃', category: 'benessere', activityTag: 'wellness', tags: ['mentale','tranquillo'] },
    ],
  },
  {
    id: 'sociale',
    name: 'Sociale & Fun',
    emoji: '🎉',
    color: '#A855F7',
    options: [
      { id: 'stand_up',    name: 'Stand-Up Comedy',     emoji: '🎤', category: 'sociale', activityTag: 'social',   tags: ['divertente','serale'] },
      { id: 'escape_room', name: 'Escape Room',         emoji: '🔐', category: 'sociale', activityTag: 'social',   tags: ['sfida','gruppo'] },
      { id: 'quiz_night',  name: 'Quiz Night',          emoji: '🧠', category: 'sociale', activityTag: 'social',   tags: ['competitivo','sociale'] },
      { id: 'mercatini',   name: 'Mercatini & Fiere',   emoji: '🏪', category: 'sociale', activityTag: 'culture',  tags: ['casual','diurno'] },
      { id: 'bowling',     name: 'Bowling',             emoji: '🎳', category: 'sociale', activityTag: 'social',   tags: ['divertente','gruppo'] },
      { id: 'karting',     name: 'Karting',             emoji: '🏎️', category: 'sociale', activityTag: 'adventure',tags: ['competitivo','adrenalina'] },
      { id: 'volontariato',name: 'Volontariato',        emoji: '❤️', category: 'sociale', activityTag: 'social',   tags: ['altruista','significativo'] },
      { id: 'lingue',      name: 'Language Exchange',   emoji: '🌐', category: 'sociale', activityTag: 'social',   tags: ['intellettuale','internazionale'] },
      { id: 'house_party', name: 'House Party',         emoji: '🏠', category: 'sociale', activityTag: 'social',   tags: ['intimo','informale'] },
      { id: 'networking',  name: 'Networking',          emoji: '🤝', category: 'sociale', activityTag: 'social',   tags: ['professionale','crescita'] },
    ],
  },
];

// ─── FLAT LIST ────────────────────────────────────────────────────────────────
export const ALL_PREFERENCES: PrefOption[] = PREFERENCES_DB.flatMap(c => c.options);

// ─── LEGACY INTERESTS MAP ─────────────────────────────────────────────────────
// Gli utenti registrati con il vecchio sistema hanno interessi con ID semplici
// (food, cinema, arte, sport...). Questo mappa garantisce la compatibilità.
const LEGACY_INTERESTS: PrefOption[] = [
  { id: 'food',         name: 'Food & Drink',  emoji: '🍕', category: 'food_drink',       activityTag: 'food'      },
  { id: 'cinema',       name: 'Cinema',        emoji: '🎬', category: 'arte_cultura',     activityTag: 'culture'   },
  { id: 'arte',         name: 'Arte',          emoji: '🎨', category: 'arte_cultura',     activityTag: 'art'       },
  { id: 'sport',        name: 'Sport',         emoji: '🏃', category: 'sport_fitness',    activityTag: 'sport'     },
  { id: 'gaming',       name: 'Gaming',        emoji: '🎮', category: 'tech_gaming',      activityTag: 'social'    },
  { id: 'lettura',      name: 'Lettura',       emoji: '📚', category: 'arte_cultura',     activityTag: 'culture'   },
  { id: 'musica',       name: 'Musica',        emoji: '🎵', category: 'musica',           activityTag: 'music'     },
  { id: 'viaggi',       name: 'Viaggi',        emoji: '✈️', category: 'viaggi_avventura', activityTag: 'adventure' },
  { id: 'natura',       name: 'Natura',        emoji: '🌿', category: 'natura_outdoor',   activityTag: 'nature'    },
  { id: 'teatro',       name: 'Teatro',        emoji: '🎭', category: 'arte_cultura',     activityTag: 'culture'   },
  { id: 'fotografia',   name: 'Fotografia',    emoji: '📸', category: 'arte_cultura',     activityTag: 'art'       },
  { id: 'cucina',       name: 'Cucina',        emoji: '👨‍🍳', category: 'food_drink',       activityTag: 'food'      },
  { id: 'tech',         name: 'Tech',          emoji: '💻', category: 'tech_gaming',      activityTag: 'culture'   },
  { id: 'fitness',      name: 'Fitness',       emoji: '💪', category: 'sport_fitness',    activityTag: 'sport'     },
  { id: 'yoga',         name: 'Yoga',          emoji: '🧘', category: 'sport_fitness',    activityTag: 'wellness'  },
  { id: 'dancing',      name: 'Ballo',         emoji: '💃', category: 'sport_fitness',    activityTag: 'social'    },
  { id: 'nightlife',    name: 'Vita Notturna', emoji: '🌙', category: 'musica',           activityTag: 'nightlife' },
  { id: 'benessere',    name: 'Benessere',     emoji: '♨️', category: 'benessere',        activityTag: 'wellness'  },
  { id: 'concerti',     name: 'Concerti',      emoji: '🎸', category: 'musica',           activityTag: 'music'     },
  { id: 'escursioni',   name: 'Escursioni',    emoji: '🥾', category: 'natura_outdoor',   activityTag: 'nature'    },
  { id: 'volontariato', name: 'Volontariato',  emoji: '❤️', category: 'sociale',          activityTag: 'social'    },
  { id: 'wellness',     name: 'Wellness',      emoji: '🌿', category: 'benessere',        activityTag: 'wellness'  },
  { id: 'adventure',    name: 'Avventura',     emoji: '🧗', category: 'viaggi_avventura', activityTag: 'adventure' },
  { id: 'culture',      name: 'Cultura',       emoji: '🏛️', category: 'arte_cultura',     activityTag: 'culture'   },
  { id: 'social',       name: 'Sociale',       emoji: '🎉', category: 'sociale',          activityTag: 'social'    },
  { id: 'nature',       name: 'Natura',        emoji: '🌿', category: 'natura_outdoor',   activityTag: 'nature'    },
  { id: 'music',        name: 'Musica',        emoji: '🎵', category: 'musica',           activityTag: 'music'     },
  { id: 'art',          name: 'Arte',          emoji: '🎨', category: 'arte_cultura',     activityTag: 'art'       },
];

// ─── HELPERS ──────────────────────────────────────────────────────────────────

/** Cerca prima nelle opzioni granulari, poi negli interessi legacy */
export const getPrefById = (id: string): PrefOption | undefined =>
  ALL_PREFERENCES.find(p => p.id === id) ?? LEGACY_INTERESTS.find(p => p.id === id);

/** Risolve una lista di ID supportando sia le nuove opzioni granulari che gli ID legacy */
export const getPrefsByIds = (ids: string[]): PrefOption[] =>
  ids.map(id => getPrefById(id)).filter(Boolean) as PrefOption[];

export const getCategoryById = (id: string): PrefCategory | undefined =>
  PREFERENCES_DB.find(c => c.id === id);

/** Dato un profilo utente con interests, ricava i tag attività per il generatore itinerari */
export const interestsToActivityTags = (interestIds: string[]): string[] => {
  const tags = interestIds
    .map(id => getPrefById(id)?.activityTag)
    .filter(Boolean) as string[];
  return [...new Set(tags)];
};

// ─── BUDGET OPTIONS ───────────────────────────────────────────────────────────
export const BUDGET_DB = [
  { id: 'free',   name: 'Gratuito',    emoji: '🆓', desc: '€0',      color: '#10B981' },
  { id: 'low',    name: 'Economico',   emoji: '🌱', desc: '< €20',   color: '#34D399' },
  { id: 'medium', name: 'Equilibrato', emoji: '⚖️', desc: '€20–50',  color: '#FBBF24' },
  { id: 'high',   name: 'Premium',     emoji: '💎', desc: '> €50',   color: '#8B5CF6' },
] as const;

export type BudgetId = typeof BUDGET_DB[number]['id'];

// ─── PERSONALITY OPTIONS ──────────────────────────────────────────────────────
export const PERSONALITY_DB = [
  { id: 'organizer',  name: 'L\'Organizzatore',  emoji: '📋', desc: 'Ti piace pianificare e coordinare' },
  { id: 'adventurer', name: 'L\'Avventuriero',   emoji: '🧭', desc: 'Cerchi sempre nuove esperienze' },
  { id: 'socializer', name: 'Il Socializzatore', emoji: '🤝', desc: 'Ami incontrare persone nuove' },
  { id: 'explorer',   name: 'L\'Esploratore',    emoji: '🔍', desc: 'Vuoi scoprire luoghi nascosti' },
  { id: 'chill',      name: 'Il Rilassato',      emoji: '😎', desc: 'Preferisci le cose tranquille' },
  { id: 'creative',   name: 'Il Creativo',       emoji: '🎨', desc: 'Ami le esperienze artistiche' },
] as const;

// ─── SOCIAL ENERGY ────────────────────────────────────────────────────────────
export const SOCIAL_ENERGY_DB = [
  { id: 'introvert', name: 'Introverso',  emoji: '🌙', desc: 'Preferisco piccoli gruppi intimi' },
  { id: 'ambivert',  name: 'Ambiverso',   emoji: '🌗', desc: 'Dipende dall\'umore e dal contesto' },
  { id: 'extrovert', name: 'Estroverso',  emoji: '☀️', desc: 'Più siamo meglio è!' },
] as const;

// ─── DISPONIBILITÀ ────────────────────────────────────────────────────────────
export const AVAILABILITY_DB = [
  { id: 'weekday_morning', name: 'Mattine feriali',  emoji: '🌅' },
  { id: 'weekday_evening', name: 'Sere feriali',     emoji: '🌆' },
  { id: 'weekend_day',     name: 'Weekend diurno',   emoji: '☀️' },
  { id: 'weekend_night',   name: 'Weekend serale',   emoji: '🌙' },
] as const;
