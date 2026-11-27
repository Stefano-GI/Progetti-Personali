// src/services/firebase/preferencesService.ts
// Unica fonte di verità per tutte le opzioni selezionabili dell'app.
// Legge da Firestore (appConfig/preferences), cache 30min, fallback offline.
// Usato da: RegisterWizardScreen, EditProfileScreen, CreateGroupScreen

import { useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './config';

// ─── Tipi ─────────────────────────────────────────────────────────────────────

export interface PrefItem {
  id: string;
  name: string;
  emoji?: string;
  icon?: string;
  color?: string;
  desc?: string;
  label?: string;
  tags?: string[];
  activityTag?: string;
  category?: string;
}

export interface PrefCategory {
  id: string;
  name: string;
  emoji: string;
  color: string;
  options: PrefItem[];
}

export interface AppPreferences {
  interestCategories: PrefCategory[];
  interests: PrefItem[];
  lifestyle: PrefItem[];
  socialEnergy: PrefItem[];
  weekendVibe: PrefItem[];
  personality: PrefItem[];
  lookingFor: PrefItem[];
  outingTypes: PrefItem[];
  availability: PrefItem[];
  groupPreference: PrefItem[];
  meetingFrequency: PrefItem[];
  budget: PrefItem[];
}

// ─── Dati di default ──────────────────────────────────────────────────────────

export const DEFAULT_PREFERENCES: AppPreferences = {

  // ══════════════════════════════════════════════════════════════════════════
  //  INTEREST CATEGORIES — 12 categorie, 300+ opzioni
  // ══════════════════════════════════════════════════════════════════════════
  interestCategories: [

    // ── 1. FOOD & DRINK ──────────────────────────────────────────────────
    {
      id: 'food_drink', name: 'Food & Drink', emoji: '🍕', color: '#F59E0B',
      options: [
        { id: 'aperitivo',    name: 'Aperitivo',           emoji: '🍹', activityTag: 'food',      tags: ['serale','sociale'] },
        { id: 'pizza',        name: 'Pizzeria',             emoji: '🍕', activityTag: 'food',      tags: ['informale','economico'] },
        { id: 'sushi',        name: 'Sushi & Giapponese',   emoji: '🍣', activityTag: 'food',      tags: ['cena','trendy'] },
        { id: 'cocktails',    name: 'Cocktail Bar',         emoji: '🍸', activityTag: 'nightlife', tags: ['notturno','sociale'] },
        { id: 'wine',         name: 'Wine Tasting',         emoji: '🍷', activityTag: 'food',      tags: ['raffinato','serale'] },
        { id: 'birra',        name: 'Craft Beer & Pub',     emoji: '🍺', activityTag: 'nightlife', tags: ['informale','serale'] },
        { id: 'brunch',       name: 'Brunch',               emoji: '🥐', activityTag: 'food',      tags: ['weekend','mattina'] },
        { id: 'street_food',  name: 'Street Food',          emoji: '🌮', activityTag: 'food',      tags: ['economico','informale'] },
        { id: 'cucina',       name: 'Cucinare insieme',     emoji: '👨‍🍳', activityTag: 'social',    tags: ['creativo','intimo'] },
        { id: 'vegano',       name: 'Vegan & Bio',          emoji: '🥗', activityTag: 'wellness',  tags: ['healthy','etico'] },
        { id: 'caffe',        name: 'Caffè & Pasticceria',  emoji: '☕', activityTag: 'social',    tags: ['mattina','rilassato'] },
        { id: 'gelato',       name: 'Gelateria',            emoji: '🍦', activityTag: 'social',    tags: ['estate','passeggiata'] },
        { id: 'barbecue',     name: 'Barbecue & Griglia',   emoji: '🥩', activityTag: 'social',    tags: ['estate','gruppo'] },
        { id: 'degustazione', name: 'Degustazioni',         emoji: '🧀', activityTag: 'food',      tags: ['raffinato','niche'] },
        { id: 'cucina_etnica',name: 'Cucina Etnica',        emoji: '🌍', activityTag: 'food',      tags: ['avventuroso','diverso'] },
        { id: 'pasticceria',  name: 'Pasticceria Artigianale', emoji: '🎂', activityTag: 'food',   tags: ['dolce','artigianale'] },
        { id: 'mercato',      name: 'Mercato Alimentare',   emoji: '🧺', activityTag: 'food',      tags: ['mattina','locale'] },
        { id: 'cocktail_making', name: 'Cocktail Making',  emoji: '🍋', activityTag: 'social',    tags: ['creativo','divertente'] },
        { id: 'food_tour',    name: 'Food Tour',            emoji: '🗺️', activityTag: 'food',      tags: ['avventura','culturale'] },
        { id: 'ristorante_stellato', name: 'Ristorante Stellato', emoji: '⭐', activityTag: 'food', tags: ['lusso','occasione'] },
      ],
    },

    // ── 2. SPORT & FITNESS ───────────────────────────────────────────────
    {
      id: 'sport_fitness', name: 'Sport & Fitness', emoji: '⚽', color: '#3B82F6',
      options: [
        { id: 'calcio',       name: 'Calcio',              emoji: '⚽', activityTag: 'sport',    tags: ['squadra','competitivo'] },
        { id: 'basket',       name: 'Basket',              emoji: '🏀', activityTag: 'sport',    tags: ['squadra','energico'] },
        { id: 'tennis',       name: 'Tennis',              emoji: '🎾', activityTag: 'sport',    tags: ['coppia','competitivo'] },
        { id: 'paddle',       name: 'Padel',               emoji: '🏓', activityTag: 'sport',    tags: ['trendy','sociale'] },
        { id: 'palestra',     name: 'Palestra & Pesi',     emoji: '💪', activityTag: 'sport',    tags: ['indoor','quotidiano'] },
        { id: 'running',      name: 'Running',             emoji: '🏃', activityTag: 'sport',    tags: ['outdoor','libero'] },
        { id: 'yoga',         name: 'Yoga',                emoji: '🧘', activityTag: 'wellness', tags: ['relax','mentale'] },
        { id: 'nuoto',        name: 'Nuoto',               emoji: '🏊', activityTag: 'sport',    tags: ['outdoor','indoor'] },
        { id: 'ciclismo',     name: 'Ciclismo',            emoji: '🚴', activityTag: 'nature',   tags: ['outdoor','avventura'] },
        { id: 'trekking',     name: 'Trekking & Hiking',   emoji: '🥾', activityTag: 'nature',   tags: ['natura','avventura'] },
        { id: 'pilates',      name: 'Pilates',             emoji: '🤸', activityTag: 'wellness', tags: ['benessere','indoor'] },
        { id: 'climbing',     name: 'Arrampicata',         emoji: '🧗', activityTag: 'adventure',tags: ['sfida','adrenalina'] },
        { id: 'surf',         name: 'Surf & SUP',          emoji: '🏄', activityTag: 'adventure',tags: ['mare','estate'] },
        { id: 'danza',        name: 'Danza & Ballo',       emoji: '💃', activityTag: 'social',   tags: ['artistico','sociale'] },
        { id: 'boxe',         name: 'Boxe & MMA',          emoji: '🥊', activityTag: 'sport',    tags: ['intenso','sfida'] },
        { id: 'beach_volley', name: 'Beach Volley',        emoji: '🏐', activityTag: 'sport',    tags: ['estate','squadra'] },
        { id: 'golf',         name: 'Golf',                emoji: '⛳', activityTag: 'sport',    tags: ['rilassato','premium'] },
        { id: 'sci',          name: 'Sci & Snowboard',     emoji: '⛷️', activityTag: 'adventure',tags: ['inverno','avventura'] },
        { id: 'crossfit',     name: 'CrossFit',            emoji: '🏋️', activityTag: 'sport',    tags: ['intenso','sfida'] },
        { id: 'calisthenics', name: 'Calisthenics',        emoji: '🤼', activityTag: 'sport',    tags: ['outdoor','sfida'] },
        { id: 'equitazione',  name: 'Equitazione',         emoji: '🏇', activityTag: 'nature',   tags: ['natura','niche'] },
        { id: 'kitesurf',     name: 'Kitesurf & Windsurf', emoji: '🪁', activityTag: 'adventure',tags: ['adrenalina','mare'] },
        { id: 'rugby',        name: 'Rugby',               emoji: '🏉', activityTag: 'sport',    tags: ['squadra','fisico'] },
        { id: 'ping_pong',    name: 'Ping Pong',           emoji: '🏓', activityTag: 'social',   tags: ['divertente','indoor'] },
        { id: 'hip_hop_dance',name: 'Hip Hop Dance',       emoji: '🕺', activityTag: 'social',   tags: ['urban','creativo'] },
      ],
    },

    // ── 3. ARTE & CULTURA ────────────────────────────────────────────────
    {
      id: 'arte_cultura', name: 'Arte & Cultura', emoji: '🎨', color: '#8B5CF6',
      options: [
        { id: 'musei',        name: 'Musei & Mostre',          emoji: '🏛️', activityTag: 'culture', tags: ['intellettuale','serio'] },
        { id: 'arte_contemp', name: 'Arte Contemporanea',      emoji: '🎨', activityTag: 'art',     tags: ['trendy','intellettuale'] },
        { id: 'teatro',       name: 'Teatro',                   emoji: '🎭', activityTag: 'culture', tags: ['serale','elegante'] },
        { id: 'cinema',       name: 'Cinema',                   emoji: '🎬', activityTag: 'culture', tags: ['serale','sociale'] },
        { id: 'fotografia',   name: 'Fotografia',               emoji: '📸', activityTag: 'art',     tags: ['creativo','outdoor'] },
        { id: 'letteratura',  name: 'Letteratura & Libri',      emoji: '📚', activityTag: 'culture', tags: ['intellettuale','tranquillo'] },
        { id: 'street_art',   name: 'Street Art & Graffiti',    emoji: '🖌️', activityTag: 'art',     tags: ['urban','creativo'] },
        { id: 'architettura', name: 'Architettura & Design',    emoji: '🏗️', activityTag: 'culture', tags: ['intellettuale','visivo'] },
        { id: 'poesia',       name: 'Poesia & Spoken Word',     emoji: '📝', activityTag: 'culture', tags: ['creativo','intimo'] },
        { id: 'scultura',     name: 'Scultura & Ceramica',      emoji: '🏺', activityTag: 'art',     tags: ['manuale','creativo'] },
        { id: 'fumetti',      name: 'Fumetti & Graphic Novel',  emoji: '💬', activityTag: 'culture', tags: ['creativo','nerd'] },
        { id: 'opera',        name: 'Opera & Lirica',           emoji: '🎼', activityTag: 'culture', tags: ['elegante','classico'] },
        { id: 'danza_class',  name: 'Danza Classica & Moderna', emoji: '🩰', activityTag: 'art',     tags: ['artistico','disciplina'] },
        { id: 'cinema_indip', name: 'Cinema Indipendente',      emoji: '🎞️', activityTag: 'culture', tags: ['intellettuale','niche'] },
        { id: 'vintage',      name: 'Vintage & Antiquariato',   emoji: '🪑', activityTag: 'culture', tags: ['nostalgia','ricerca'] },
        { id: 'calligrafia',  name: 'Calligrafia & Lettering',  emoji: '✒️', activityTag: 'art',     tags: ['creativo','zen'] },
        { id: 'illustrazione',name: 'Illustrazione & Drawing',  emoji: '✏️', activityTag: 'art',     tags: ['creativo','tranquillo'] },
        { id: 'festival_art', name: 'Festival Artistici',       emoji: '🎪', activityTag: 'culture', tags: ['estate','culturale'] },
        { id: 'tour_guidato', name: 'Tour Guidati & Storie',    emoji: '🗺️', activityTag: 'culture', tags: ['curioso','sociale'] },
        { id: 'moda_fashion', name: 'Moda & Fashion',           emoji: '👗', activityTag: 'art',     tags: ['trendy','visivo'] },
      ],
    },

    // ── 4. MUSICA ────────────────────────────────────────────────────────
    {
      id: 'musica', name: 'Musica', emoji: '🎵', color: '#EC4899',
      options: [
        { id: 'concerti',    name: 'Concerti Live',          emoji: '🎸', activityTag: 'music',     tags: ['energico','serale'] },
        { id: 'club',        name: 'Club & Discoteca',       emoji: '🎧', activityTag: 'nightlife', tags: ['notturno','energico'] },
        { id: 'jazz',        name: 'Jazz & Blues',           emoji: '🎷', activityTag: 'music',     tags: ['raffinato','serale'] },
        { id: 'classica',    name: 'Musica Classica',        emoji: '🎻', activityTag: 'culture',   tags: ['elegante','classico'] },
        { id: 'pop_indie',   name: 'Pop & Indie',            emoji: '🎤', activityTag: 'music',     tags: ['trendy','sociale'] },
        { id: 'rap_hiphop',  name: 'Rap & Hip Hop',         emoji: '🎙️', activityTag: 'music',     tags: ['urban','energico'] },
        { id: 'electronic',  name: 'Elettronica & Techno',  emoji: '🎛️', activityTag: 'nightlife', tags: ['notturno','tecnologico'] },
        { id: 'folk',        name: 'Folk & Acustico',       emoji: '🪕', activityTag: 'music',     tags: ['autentico','intimo'] },
        { id: 'karaoke',     name: 'Karaoke',               emoji: '🎙️', activityTag: 'social',    tags: ['divertente','sociale'] },
        { id: 'festival',    name: 'Festival Musicali',     emoji: '🎪', activityTag: 'music',     tags: ['estate','avventura'] },
        { id: 'reggae',      name: 'Reggae & Ska',          emoji: '🌿', activityTag: 'music',     tags: ['rilassato','tropicale'] },
        { id: 'metal',       name: 'Rock & Metal',          emoji: '🤘', activityTag: 'music',     tags: ['energico','ribelle'] },
        { id: 'rnb_soul',    name: 'R&B & Soul',            emoji: '🎶', activityTag: 'music',     tags: ['sensuale','groove'] },
        { id: 'suonare',     name: 'Suonare uno Strumento', emoji: '🎹', activityTag: 'art',       tags: ['creativo','disciplina'] },
        { id: 'dj_set',      name: 'DJ Set & Mixing',       emoji: '🎚️', activityTag: 'nightlife', tags: ['notturno','creativo'] },
        { id: 'canto',       name: 'Canto & Voce',          emoji: '🎵', activityTag: 'art',       tags: ['creativo','espressivo'] },
        { id: 'vinile',      name: 'Collezionismo Vinili',  emoji: '💿', activityTag: 'culture',   tags: ['niche','nostalgia'] },
        { id: 'trap',        name: 'Trap & Drill',          emoji: '🔊', activityTag: 'music',     tags: ['urban','giovanile'] },
        { id: 'latin',       name: 'Salsa & Latin',         emoji: '🪩', activityTag: 'social',    tags: ['ballo','passione'] },
        { id: 'open_mic',    name: 'Open Mic & Live Lounge',emoji: '🎤', activityTag: 'music',     tags: ['intimo','autentico'] },
      ],
    },

    // ── 5. NATURA & OUTDOOR ──────────────────────────────────────────────
    {
      id: 'natura_outdoor', name: 'Natura & Outdoor', emoji: '🌿', color: '#10B981',
      options: [
        { id: 'montagna',   name: 'Montagna & Vette',       emoji: '⛰️', activityTag: 'nature',    tags: ['avventura','fisico'] },
        { id: 'mare',       name: 'Mare & Spiaggia',        emoji: '🏖️', activityTag: 'nature',    tags: ['estate','relax'] },
        { id: 'parchi',     name: 'Parchi & Giardini',      emoji: '🌳', activityTag: 'nature',    tags: ['relax','urbano'] },
        { id: 'camping',    name: 'Camping & Glamping',     emoji: '⛺', activityTag: 'adventure', tags: ['avventura','notturno'] },
        { id: 'kayak',      name: 'Kayak & Canoa',          emoji: '🛶', activityTag: 'adventure', tags: ['acqua','avventura'] },
        { id: 'picnic',     name: 'Picnic',                 emoji: '🧺', activityTag: 'social',    tags: ['rilassato','sociale'] },
        { id: 'birdwatch',  name: 'Birdwatching',           emoji: '🦜', activityTag: 'nature',    tags: ['tranquillo','niche'] },
        { id: 'orto',       name: 'Orto & Giardinaggio',   emoji: '🌱', activityTag: 'wellness',  tags: ['manuale','zen'] },
        { id: 'stargazing', name: 'Astronomia & Stelle',    emoji: '🔭', activityTag: 'culture',   tags: ['notturno','romantico'] },
        { id: 'cascate',    name: 'Cascate & Laghi',        emoji: '💧', activityTag: 'nature',    tags: ['fotogenico','avventura'] },
        { id: 'fotografia_nat', name: 'Fotografia Naturalistica', emoji: '🌸', activityTag: 'art', tags: ['outdoor','creativo'] },
        { id: 'foraging',   name: 'Foraging & Funghi',      emoji: '🍄', activityTag: 'nature',    tags: ['curioso','stagionale'] },
        { id: 'snorkeling', name: 'Snorkeling & Immersioni',emoji: '🤿', activityTag: 'adventure', tags: ['mare','avventura'] },
        { id: 'via_ferrata',name: 'Via Ferrata',            emoji: '⛏️', activityTag: 'adventure', tags: ['sfida','montagna'] },
        { id: 'safari',     name: 'Safari & Natura Selvaggia', emoji: '🦁', activityTag: 'adventure', tags: ['avventura','niche'] },
        { id: 'trail',      name: 'Trail Running',          emoji: '🏔️', activityTag: 'sport',     tags: ['outdoor','sfida'] },
        { id: 'parasailing',name: 'Parapendio & Volo',      emoji: '🪂', activityTag: 'adventure', tags: ['adrenalina','libertà'] },
        { id: 'apnea',      name: 'Apnea & Freediving',     emoji: '🌊', activityTag: 'adventure', tags: ['zen','sfida'] },
      ],
    },

    // ── 6. TECH & GAMING ─────────────────────────────────────────────────
    {
      id: 'tech_gaming', name: 'Tech & Gaming', emoji: '💻', color: '#6366F1',
      options: [
        { id: 'gaming',       name: 'Gaming & Videogame',    emoji: '🎮', activityTag: 'social',   tags: ['casa','online'] },
        { id: 'board_games',  name: 'Board Games & Giochi',  emoji: '🎲', activityTag: 'social',   tags: ['gruppo','strategia'] },
        { id: 'tech',         name: 'Tech & Startup',        emoji: '💻', activityTag: 'culture',  tags: ['intellettuale','futuro'] },
        { id: 'vr',           name: 'VR & Realtà Aumentata', emoji: '🥽', activityTag: 'adventure',tags: ['innovativo','niche'] },
        { id: 'esports',      name: 'Esports & Tornei',      emoji: '🏆', activityTag: 'sport',    tags: ['competitivo','online'] },
        { id: 'podcast',      name: 'Podcast & Talk Show',   emoji: '🎙️', activityTag: 'culture',  tags: ['intellettuale','informativo'] },
        { id: 'hackathon',    name: 'Hackathon & Coding',    emoji: '⚡', activityTag: 'social',   tags: ['intenso','creativo'] },
        { id: 'ai_ml',        name: 'AI & Machine Learning', emoji: '🤖', activityTag: 'culture',  tags: ['futuro','intellettuale'] },
        { id: 'crypto_web3',  name: 'Crypto & Web3',         emoji: '🪙', activityTag: 'culture',  tags: ['futuro','rischio'] },
        { id: 'retrogaming',  name: 'Retrogaming & Arcade',  emoji: '👾', activityTag: 'social',   tags: ['nostalgia','divertente'] },
        { id: 'droni',        name: 'Droni & FPV',           emoji: '🚁', activityTag: 'adventure',tags: ['creativo','tecnico'] },
        { id: 'homelab',      name: 'Homelab & DIY Tech',    emoji: '🖥️', activityTag: 'culture',  tags: ['geek','manuale'] },
        { id: 'photography_edit', name: 'Editing Foto & Video', emoji: '🖼️', activityTag: 'art',  tags: ['creativo','tecnico'] },
        { id: 'streaming',    name: 'Streaming & Content',   emoji: '📺', activityTag: 'social',   tags: ['creativo','online'] },
        { id: 'robotica',     name: 'Robotica & Arduino',    emoji: '🔧', activityTag: 'culture',  tags: ['tecnico','manuale'] },
      ],
    },

    // ── 7. VIAGGI & AVVENTURA ────────────────────────────────────────────
    {
      id: 'viaggi_avventura', name: 'Viaggi & Avventura', emoji: '✈️', color: '#F97316',
      options: [
        { id: 'viaggi_eu',      name: 'City Break Europa',      emoji: '🇪🇺', activityTag: 'adventure', tags: ['culturale','weekend'] },
        { id: 'viaggi_mondo',   name: 'Giro del Mondo',         emoji: '🌍', activityTag: 'adventure', tags: ['avventura','libertà'] },
        { id: 'weekend_out',    name: 'Weekend Fuori Porta',    emoji: '🚗', activityTag: 'adventure', tags: ['facile','frequente'] },
        { id: 'backpack',       name: 'Backpacking',            emoji: '🎒', activityTag: 'adventure', tags: ['economico','avventura'] },
        { id: 'road_trip',      name: 'Road Trip',              emoji: '🛣️', activityTag: 'adventure', tags: ['libertà','avventura'] },
        { id: 'crociere',       name: 'Crociere & Yacht',       emoji: '🚢', activityTag: 'social',    tags: ['comfort','social'] },
        { id: 'volontariato_int', name: 'Volontariato Estero',  emoji: '🌱', activityTag: 'social',    tags: ['altruista','avventura'] },
        { id: 'turismo_lento',  name: 'Turismo Lento & Slow',  emoji: '🐢', activityTag: 'nature',    tags: ['relax','autentico'] },
        { id: 'viaggi_moto',    name: 'Moto Tour',              emoji: '🏍️', activityTag: 'adventure', tags: ['libertà','adrenalina'] },
        { id: 'esplora_italia', name: 'Borghi & Italia Nascosta', emoji: '🏘️', activityTag: 'culture', tags: ['culturale','autentico'] },
        { id: 'surf_trip',      name: 'Surf Trip',              emoji: '🏄', activityTag: 'adventure', tags: ['mare','adrenalina'] },
        { id: 'storico',        name: 'Turismo Storico',        emoji: '🏰', activityTag: 'culture',   tags: ['culturale','intellettuale'] },
        { id: 'enogastronomia', name: 'Turismo Enogastronomico', emoji: '🍇', activityTag: 'food',     tags: ['gusto','autentico'] },
        { id: 'avventura_extreme', name: 'Avventura Estrema',  emoji: '🪂', activityTag: 'adventure', tags: ['adrenalina','niche'] },
      ],
    },

    // ── 8. BENESSERE & RELAX ─────────────────────────────────────────────
    {
      id: 'benessere', name: 'Benessere & Relax', emoji: '🧘', color: '#14B8A6',
      options: [
        { id: 'spa',          name: 'Spa & Terme',             emoji: '♨️', activityTag: 'wellness', tags: ['relax','cura'] },
        { id: 'meditazione',  name: 'Meditazione',             emoji: '🧘', activityTag: 'wellness', tags: ['mentale','tranquillo'] },
        { id: 'massaggi',     name: 'Massaggi',                emoji: '💆', activityTag: 'wellness', tags: ['relax','fisico'] },
        { id: 'mindfulness',  name: 'Mindfulness & Respiro',   emoji: '🍃', activityTag: 'wellness', tags: ['mentale','zen'] },
        { id: 'olistico',     name: 'Benessere Olistico',      emoji: '🌸', activityTag: 'wellness', tags: ['spirituale','alternativo'] },
        { id: 'lettura_cafe', name: 'Lettura al Caffè',        emoji: '📖', activityTag: 'social',   tags: ['rilassato','intimo'] },
        { id: 'sonno',        name: 'Sleep Wellness',          emoji: '😴', activityTag: 'wellness', tags: ['salute','quotidiano'] },
        { id: 'cold_therapy', name: 'Cold Therapy & Ice Bath', emoji: '🧊', activityTag: 'wellness', tags: ['sfida','benessere'] },
        { id: 'sauna',        name: 'Sauna & Hammam',          emoji: '🔥', activityTag: 'wellness', tags: ['relax','sociale'] },
        { id: 'naturopat',    name: 'Naturopatia & Erbe',      emoji: '🌿', activityTag: 'wellness', tags: ['naturale','alternativo'] },
        { id: 'journaling',   name: 'Journaling & Scrittura',  emoji: '✍️', activityTag: 'culture',  tags: ['introspettivo','creativo'] },
        { id: 'digitale_detox', name: 'Digital Detox',        emoji: '📵', activityTag: 'wellness', tags: ['equilibrio','consapevole'] },
        { id: 'bagno_foresta',name: 'Bagno in Foresta',        emoji: '🌲', activityTag: 'nature',   tags: ['zen','natura'] },
        { id: 'ayurveda',     name: 'Ayurveda & Tradizioni',   emoji: '🕯️', activityTag: 'wellness', tags: ['spirituale','niche'] },
      ],
    },

    // ── 9. SOCIALE & FUN ─────────────────────────────────────────────────
    {
      id: 'sociale', name: 'Sociale & Fun', emoji: '🎉', color: '#A855F7',
      options: [
        { id: 'stand_up',     name: 'Stand-Up Comedy',       emoji: '🎤', activityTag: 'social',    tags: ['divertente','serale'] },
        { id: 'escape_room',  name: 'Escape Room',           emoji: '🔐', activityTag: 'social',    tags: ['sfida','gruppo'] },
        { id: 'quiz_night',   name: 'Quiz Night & Trivia',   emoji: '🧠', activityTag: 'social',    tags: ['competitivo','sociale'] },
        { id: 'bowling',      name: 'Bowling',               emoji: '🎳', activityTag: 'social',    tags: ['divertente','gruppo'] },
        { id: 'karting',      name: 'Karting & Go-Kart',     emoji: '🏎️', activityTag: 'adventure', tags: ['adrenalina','competitivo'] },
        { id: 'volontariato', name: 'Volontariato',          emoji: '❤️', activityTag: 'social',    tags: ['altruista','significativo'] },
        { id: 'lingue',       name: 'Language Exchange',     emoji: '🌐', activityTag: 'social',    tags: ['intellettuale','internazionale'] },
        { id: 'house_party',  name: 'House Party',           emoji: '🏠', activityTag: 'social',    tags: ['intimo','informale'] },
        { id: 'networking',   name: 'Networking & Business', emoji: '🤝', activityTag: 'social',    tags: ['professionale','crescita'] },
        { id: 'giochi_bevi',  name: 'Giochi & Drinking Game',emoji: '🎯', activityTag: 'social',    tags: ['divertente','notturno'] },
        { id: 'laser_game',   name: 'Laser Game & Paintball',emoji: '🔫', activityTag: 'social',    tags: ['adrenalina','gruppo'] },
        { id: 'improv',       name: 'Improvvisazione Teatrale', emoji: '🎭', activityTag: 'social', tags: ['creativo','divertente'] },
        { id: 'giochi_tavolo',name: 'Serate Giochi da Tavolo',emoji: '♟️', activityTag: 'social',   tags: ['strategia','intimo'] },
        { id: 'cinema_casa',  name: 'Movie Night',           emoji: '🍿', activityTag: 'social',    tags: ['casalingo','comodo'] },
        { id: 'cena_etnica',  name: 'Cena Internazionale',   emoji: '🌎', activityTag: 'food',      tags: ['diverso','curioso'] },
        { id: 'festa_tema',   name: 'Feste a Tema',          emoji: '🎭', activityTag: 'social',    tags: ['creativo','memorabile'] },
        { id: 'karaoke_bar',  name: 'Karaoke Bar',           emoji: '🎤', activityTag: 'social',    tags: ['divertente','liberatorio'] },
        { id: 'comedy_club',  name: 'Comedy Club',           emoji: '😂', activityTag: 'social',    tags: ['divertente','serale'] },
      ],
    },

    // ── 10. CREATIVITÀ & HOBBY ───────────────────────────────────────────
    {
      id: 'creativita_hobby', name: 'Creatività & Hobby', emoji: '🎨', color: '#F472B6',
      options: [
        { id: 'pittura',      name: 'Pittura & Acquerello',   emoji: '🖌️', activityTag: 'art',     tags: ['creativo','rilassato'] },
        { id: 'ceramica',     name: 'Ceramica & Pottery',     emoji: '🏺', activityTag: 'art',     tags: ['manuale','zen'] },
        { id: 'handmade',     name: 'Handmade & Artigianato', emoji: '🧵', activityTag: 'art',     tags: ['manuale','creativo'] },
        { id: 'origami',      name: 'Origami & Paper Art',    emoji: '🦢', activityTag: 'art',     tags: ['zen','precisione'] },
        { id: 'woodworking',  name: 'Woodworking & Falegnameria', emoji: '🪵', activityTag: 'art', tags: ['manuale','soddisfacente'] },
        { id: 'sewing',       name: 'Cucito & Sartoria',      emoji: '🧶', activityTag: 'art',     tags: ['creativo','paziente'] },
        { id: 'gioielleria',  name: 'Gioielleria & Bigiotteria', emoji: '💎', activityTag: 'art',  tags: ['preciso','creativo'] },
        { id: 'candle',       name: 'Candele & Saponi Artigianali', emoji: '🕯️', activityTag: 'art', tags: ['aromatico','regalo'] },
        { id: 'tattoo_art',   name: 'Tattoo Art',             emoji: '🖊️', activityTag: 'art',     tags: ['artistico','permanente'] },
        { id: 'garden_design',name: 'Garden Design',          emoji: '🌺', activityTag: 'nature',  tags: ['creativo','zen'] },
        { id: 'lego',         name: 'LEGO & Modellismo',      emoji: '🧱', activityTag: 'social',  tags: ['preciso','soddisfacente'] },
        { id: 'puzzle',       name: 'Puzzle & Enigmistica',   emoji: '🧩', activityTag: 'social',  tags: ['paziente','rilassato'] },
        { id: 'baking',       name: 'Baking & Pasticceria',   emoji: '🧁', activityTag: 'food',    tags: ['creativo','dolce'] },
        { id: 'fermentazione',name: 'Fermentazione & Brewing',emoji: '🍺', activityTag: 'food',    tags: ['paziente','scientifico'] },
        { id: 'cosplay',      name: 'Cosplay & Costume Design', emoji: '🦸', activityTag: 'art',   tags: ['creativo','nerd'] },
        { id: 'street_photo', name: 'Street Photography',    emoji: '📷', activityTag: 'art',      tags: ['urban','narrativo'] },
        { id: 'video_making', name: 'Video Making & Vlog',    emoji: '🎥', activityTag: 'art',     tags: ['narrativo','creativo'] },
      ],
    },

    // ── 11. SPIRITUALITÀ & CRESCITA ──────────────────────────────────────
    {
      id: 'spiritualita', name: 'Crescita & Spiritualità', emoji: '✨', color: '#A78BFA',
      options: [
        { id: 'crescita_pers',name: 'Crescita Personale',    emoji: '🌱', activityTag: 'wellness', tags: ['consapevole','miglioramento'] },
        { id: 'filosofia',    name: 'Filosofia & Etica',     emoji: '🦉', activityTag: 'culture',  tags: ['intellettuale','profondo'] },
        { id: 'psicologia',   name: 'Psicologia & Mente',    emoji: '🧠', activityTag: 'culture',  tags: ['intellettuale','umano'] },
        { id: 'spiritualita', name: 'Spiritualità',          emoji: '🕊️', activityTag: 'wellness', tags: ['interiore','pace'] },
        { id: 'astrologia',   name: 'Astrologia & Tarocchi', emoji: '♈', activityTag: 'social',    tags: ['mistico','sociale'] },
        { id: 'numerologia',  name: 'Numerologia & Energia', emoji: '🔢', activityTag: 'wellness', tags: ['mistico','niche'] },
        { id: 'lettura_tarot',name: 'Tarocchi & Oracoli',    emoji: '🃏', activityTag: 'social',    tags: ['mistico','intuitivo'] },
        { id: 'manifestazione', name: 'Manifestazione & LOA', emoji: '🌟', activityTag: 'wellness', tags: ['positivo','motivazione'] },
        { id: 'stoicismo',    name: 'Stoicismo & Filosofia', emoji: '📜', activityTag: 'culture',  tags: ['disciplina','saggezza'] },
        { id: 'biohacking',   name: 'Biohacking & Longevità',emoji: '🔬', activityTag: 'wellness', tags: ['scientifico','futuro'] },
        { id: 'ted_talks',    name: 'TED Talks & Lecture',   emoji: '💡', activityTag: 'culture',  tags: ['intellettuale','motivazione'] },
        { id: 'coaching',     name: 'Life Coaching',         emoji: '🎯', activityTag: 'social',    tags: ['miglioramento','strutturato'] },
      ],
    },

    // ── 12. NIGHTLIFE & SERATA ───────────────────────────────────────────
    {
      id: 'nightlife', name: 'Nightlife & Serata', emoji: '🌙', color: '#7C3AED',
      options: [
        { id: 'rooftop',      name: 'Rooftop Bar',           emoji: '🌃', activityTag: 'nightlife', tags: ['panorama','trendy'] },
        { id: 'speakeasy',    name: 'Speakeasy & Bar Segreti',emoji: '🚪', activityTag: 'nightlife', tags: ['esclusivo','avventuroso'] },
        { id: 'wine_bar',     name: 'Wine Bar',              emoji: '🍷', activityTag: 'nightlife', tags: ['raffinato','intimo'] },
        { id: 'cocktail_bar', name: 'Cocktail Bar Premium',  emoji: '🍸', activityTag: 'nightlife', tags: ['artigianale','serale'] },
        { id: 'discoteca',    name: 'Discoteca & Clubbing',  emoji: '🎧', activityTag: 'nightlife', tags: ['energico','notturno'] },
        { id: 'after',        name: 'After & Dopoclub',      emoji: '🌅', activityTag: 'nightlife', tags: ['notturno','selvatico'] },
        { id: 'lounge',       name: 'Lounge Bar',            emoji: '🛋️', activityTag: 'nightlife', tags: ['relax','chic'] },
        { id: 'pub_quiz',     name: 'Pub & Beer Garden',     emoji: '🍻', activityTag: 'nightlife', tags: ['informale','sociale'] },
        { id: 'casino_gioco', name: 'Casino & Poker Night',  emoji: '🃏', activityTag: 'social',    tags: ['rischio','adrenalina'] },
        { id: 'sunset_aperitivo', name: 'Sunset Aperitivo', emoji: '🌇', activityTag: 'food',       tags: ['romantico','serale'] },
        { id: 'terrazza',     name: 'Terrazza & Garden Party', emoji: '🌿', activityTag: 'social',  tags: ['estate','rilassato'] },
        { id: 'underground',  name: 'Underground & Alternative', emoji: '⚡', activityTag: 'nightlife', tags: ['ribelle','autentico'] },
        { id: 'rave',         name: 'Rave & Festival',       emoji: '🔊', activityTag: 'nightlife', tags: ['energico','liberatorio'] },
      ],
    },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  INTERESTS — lista flat dei tag principali (usata per itinerari e matching)
  // ══════════════════════════════════════════════════════════════════════════
  interests: [
    { id: 'food',         name: 'Food & Drink',   emoji: '🍕' },
    { id: 'cinema',       name: 'Cinema',         emoji: '🎬' },
    { id: 'arte',         name: 'Arte',           emoji: '🎨' },
    { id: 'sport',        name: 'Sport',          emoji: '🏃' },
    { id: 'gaming',       name: 'Gaming',         emoji: '🎮' },
    { id: 'lettura',      name: 'Lettura',        emoji: '📚' },
    { id: 'musica',       name: 'Musica',         emoji: '🎵' },
    { id: 'viaggi',       name: 'Viaggi',         emoji: '✈️' },
    { id: 'natura',       name: 'Natura',         emoji: '🌿' },
    { id: 'teatro',       name: 'Teatro',         emoji: '🎭' },
    { id: 'fotografia',   name: 'Fotografia',     emoji: '📸' },
    { id: 'cucina',       name: 'Cucina',         emoji: '👨‍🍳' },
    { id: 'tech',         name: 'Tech',           emoji: '💻' },
    { id: 'fitness',      name: 'Fitness',        emoji: '💪' },
    { id: 'yoga',         name: 'Yoga',           emoji: '🧘' },
    { id: 'dancing',      name: 'Ballo',          emoji: '💃' },
    { id: 'benessere',    name: 'Benessere',      emoji: '♨️' },
    { id: 'concerti',     name: 'Concerti',       emoji: '🎸' },
    { id: 'escursioni',   name: 'Escursioni',     emoji: '🥾' },
    { id: 'volontariato', name: 'Volontariato',   emoji: '❤️' },
    { id: 'cocktails',    name: 'Cocktail',       emoji: '🍸' },
    { id: 'nightlife',    name: 'Vita Notturna',  emoji: '🌙' },
    { id: 'climbing',     name: 'Arrampicata',    emoji: '🧗' },
    { id: 'surf',         name: 'Surf',           emoji: '🏄' },
    { id: 'paddle',       name: 'Padel',          emoji: '🏓' },
    { id: 'ski',          name: 'Sci',            emoji: '⛷️' },
    { id: 'camping',      name: 'Camping',        emoji: '⛺' },
    { id: 'podcast',      name: 'Podcast',        emoji: '🎙️' },
    { id: 'astrology',    name: 'Astrologia',     emoji: '♈' },
    { id: 'vino',         name: 'Vino & Deguste', emoji: '🍷' },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  LIFESTYLE — chi sei nel quotidiano
  // ══════════════════════════════════════════════════════════════════════════
  lifestyle: [
    { id: 'active',       name: 'Attivo',          icon: 'fitness',         emoji: '⚡', desc: 'Sempre in movimento' },
    { id: 'chill',        name: 'Rilassato',        icon: 'cafe',            emoji: '😎', desc: 'La lentezza è una virtù' },
    { id: 'foodie',       name: 'Foodie',           icon: 'restaurant',      emoji: '🍽️', desc: 'Vivo per mangiare bene' },
    { id: 'traveler',     name: 'Viaggiatore',      icon: 'airplane',        emoji: '✈️', desc: 'Il mondo è il mio cortile' },
    { id: 'creative',     name: 'Creativo',         icon: 'color-palette',   emoji: '🎨', desc: 'La vita è una tela' },
    { id: 'night-owl',    name: 'Nottambulo',       icon: 'moon',            emoji: '🌙', desc: 'Quando tutti dormono, io brillo' },
    { id: 'early-bird',   name: 'Mattiniero',       icon: 'sunny',           emoji: '🌅', desc: 'Il mattino ha l\'oro in bocca' },
    { id: 'bookworm',     name: 'Lettore Accanito', icon: 'book',            emoji: '📚', desc: 'Un libro al giorno toglie il noia di torno' },
    { id: 'sporty',       name: 'Sportivo',         icon: 'football',        emoji: '🏃', desc: 'Mens sana in corpore sano' },
    { id: 'social',       name: 'Sociale',          icon: 'people',          emoji: '🎉', desc: 'Più siamo, meglio stiamo' },
    { id: 'wellness',     name: 'Wellness Lover',   icon: 'leaf',            emoji: '🌿', desc: 'Mente, corpo e spirito in equilibrio' },
    { id: 'tech-geek',    name: 'Tech Geek',        icon: 'laptop',          emoji: '💻', desc: 'Il futuro è adesso' },
    { id: 'homebody',     name: 'Casalingo',        icon: 'home',            emoji: '🏠', desc: 'La migliore serata è a casa mia' },
    { id: 'adventurer',   name: 'Avventuriero',     icon: 'compass',         emoji: '🧭', desc: 'Il rischio è il mio pane quotidiano' },
    { id: 'minimalist',   name: 'Minimalista',      icon: 'remove-circle',   emoji: '⚪', desc: 'Meno è meglio' },
    { id: 'environmentalist', name: 'Eco-Friendly', icon: 'earth',           emoji: '🌍', desc: 'Rispetto il pianeta ogni giorno' },
    { id: 'entrepreneur', name: 'Imprenditore',     icon: 'briefcase',       emoji: '💼', desc: 'Costruisco il futuro' },
    { id: 'artist',       name: 'Artista',          icon: 'brush',           emoji: '🖌️', desc: 'L\'arte è la mia lingua' },
    { id: 'gourmet',      name: 'Gourmet',          icon: 'wine',            emoji: '🍾', desc: 'Solo il meglio merita il mio palato' },
    { id: 'digital-nomad',name: 'Digital Nomad',    icon: 'globe',           emoji: '🌐', desc: 'Lavoro da ovunque, vivo ovunque' },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  SOCIAL ENERGY
  // ══════════════════════════════════════════════════════════════════════════
  socialEnergy: [
    { id: 'introvert', name: 'Introverso',  label: 'Introverso',  desc: 'Ricarico le batterie in solitudine o con pochi intimi', icon: 'moon-outline',         emoji: '🌙' },
    { id: 'ambivert',  name: 'Ambiverso',   label: 'Ambiverso',   desc: 'Mi adatto: a volte cerco la folla, a volte il silenzio',  icon: 'partly-sunny-outline', emoji: '🌗' },
    { id: 'extrovert', name: 'Estroverso',  label: 'Estroverso',  desc: 'L\'energia degli altri mi fa volare, più siamo meglio è', icon: 'sunny-outline',        emoji: '☀️' },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  WEEKEND VIBE
  // ══════════════════════════════════════════════════════════════════════════
  weekendVibe: [
    { id: 'relaxed',     name: 'Full Relax 🛋️',       emoji: '🛋️', desc: 'Divano, serie TV e ordino cibo — il paradiso esiste' },
    { id: 'adventurous', name: 'Tutto Gas 🧗',        emoji: '🧗', desc: 'Nuove sfide, posti nuovi, brutte ginocchia' },
    { id: 'spontaneous', name: 'Spontaneo ⚡',        emoji: '⚡', desc: 'Decido 5 minuti prima, sempre' },
    { id: 'planner',     name: 'Pianificato 📋',      emoji: '📋', desc: 'Ho già prenotato per il weekend del 2026' },
    { id: 'social',      name: 'Tutto Fuori 🎉',      emoji: '🎉', desc: 'Venerdì, sabato E domenica fuori — il lunedì è per i deboli' },
    { id: 'cultural',    name: 'Culturale 🎭',        emoji: '🎭', desc: 'Mostre, teatro, concerti — nutrirsi di bellezza' },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  PERSONALITY
  // ══════════════════════════════════════════════════════════════════════════
  personality: [
    { id: 'adventurer',  name: 'Avventuriero',    label: 'Avventuriero',    icon: 'rocket-outline',    color: '#F87171', emoji: '🚀', desc: 'Primo a fare la cosa pazza' },
    { id: 'socializer',  name: 'Socializzatore',  label: 'Socializzatore',  icon: 'people-outline',    color: '#818CF8', emoji: '🤝', desc: 'Conosce tutti e tutti conoscono me' },
    { id: 'explorer',    name: 'Esploratore',     label: 'Esploratore',     icon: 'compass-outline',   color: '#34D399', emoji: '🧭', desc: 'Sempre alla ricerca di posti nascosti' },
    { id: 'chill',       name: 'Rilassato',       label: 'Rilassato',       icon: 'leaf-outline',      color: '#6EE7B7', emoji: '😎', desc: 'Zen e mai stressato' },
    { id: 'organizer',   name: 'Organizzatore',   label: 'Organizzatore',   icon: 'grid-outline',      color: '#FCD34D', emoji: '📋', desc: 'Se non pianifico io, non va da nessuna parte' },
    { id: 'creative',    name: 'Creativo',        label: 'Creativo',        icon: 'color-palette',     color: '#F472B6', emoji: '🎨', desc: 'Vedo possibilità dove gli altri vedono routine' },
    { id: 'empath',      name: 'Empatico',        label: 'Empatico',        icon: 'heart-outline',     color: '#FB7185', emoji: '💙', desc: 'Sento le emozioni degli altri come se fossero mie' },
    { id: 'visionary',   name: 'Visionario',      label: 'Visionario',      icon: 'bulb-outline',      color: '#A78BFA', emoji: '💡', desc: 'Penso in grande, sempre' },
    { id: 'rebel',       name: 'Ribelle',         label: 'Ribelle',         icon: 'flame-outline',     color: '#F97316', emoji: '🔥', desc: 'Le regole sono fatte per essere messe in discussione' },
    { id: 'nerd',        name: 'Nerd',            label: 'Nerd',            icon: 'glasses-outline',   color: '#60A5FA', emoji: '🤓', desc: 'Appassionato profondo di tutto ciò che amo' },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  LOOKING FOR
  // ══════════════════════════════════════════════════════════════════════════
  lookingFor: [
    { id: 'friends',      name: 'Nuove amicizie',       icon: 'people',          emoji: '👥', desc: 'Espandere il mio cerchio social' },
    { id: 'networking',   name: 'Networking',            icon: 'briefcase',       emoji: '💼', desc: 'Connessioni professionali e opportunità' },
    { id: 'events',       name: 'Compagni di uscita',   icon: 'calendar',        emoji: '📅', desc: 'Qualcuno con cui uscire senza impegno' },
    { id: 'sports',       name: 'Partner sportivo',     icon: 'basketball',      emoji: '⚽', desc: 'Con cui allenarsi o giocare' },
    { id: 'hobbies',      name: 'Appassionati come me', icon: 'game-controller', emoji: '🎮', desc: 'Condividere passioni e hobby' },
    { id: 'language',     name: 'Language Exchange',    icon: 'language',        emoji: '🌐', desc: 'Praticare lingue straniere' },
    { id: 'study',        name: 'Studio & Crescita',    icon: 'school',          emoji: '📖', desc: 'Imparare insieme' },
    { id: 'creativity',   name: 'Creatività condivisa', icon: 'color-palette',   emoji: '🎨', desc: 'Progetti artistici e creativi' },
    { id: 'travel_buddy', name: 'Travel Buddy',         icon: 'airplane',        emoji: '✈️', desc: 'Con cui esplorare il mondo' },
    { id: 'mentor',       name: 'Mentore o Allievo',    icon: 'school',          emoji: '🎓', desc: 'Scambio di conoscenza ed esperienza' },
    { id: 'workout',      name: 'Workout Buddy',        icon: 'fitness',         emoji: '💪', desc: 'Motivarsi in palestra' },
    { id: 'nightlife_p',  name: 'Compagno di serata',  icon: 'moon',            emoji: '🌙', desc: 'Uscire di notte senza stress' },
    { id: 'foodie_buddy', name: 'Foodie Partner',       icon: 'restaurant',      emoji: '🍽️', desc: 'Esplorare ristoranti e posti fighi' },
    { id: 'mindset',      name: 'Mindset simile',       icon: 'bulb',            emoji: '🧠', desc: 'Pensiero aperto e crescita personale' },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  OUTING TYPES
  // ══════════════════════════════════════════════════════════════════════════
  outingTypes: [
    { id: 'aperitivo',    name: 'Aperitivo',         emoji: '🍹', desc: 'Il rito serale intoccabile' },
    { id: 'sport',        name: 'Sport & Attività',  emoji: '⚽', desc: 'Muoversi insieme' },
    { id: 'cultura',      name: 'Musei & Mostre',    emoji: '🏛️', desc: 'Nutrire la mente' },
    { id: 'viaggi',       name: 'Gita & Viaggio',    emoji: '🗺️', desc: 'Esplorare fuori città' },
    { id: 'concerti',     name: 'Concerti & Live',   emoji: '🎤', desc: 'Musica dal vivo' },
    { id: 'escursioni',   name: 'Escursioni',        emoji: '🥾', desc: 'Natura e cammino' },
    { id: 'cucina',       name: 'Cooking Together',  emoji: '👨‍🍳', desc: 'Cucinare è un atto d\'amore' },
    { id: 'cinema',       name: 'Cinema & Film',     emoji: '🎬', desc: 'Grandi e piccoli schermi' },
    { id: 'giochi',       name: 'Serate Giochi',     emoji: '🎲', desc: 'Board game, carte, trivia' },
    { id: 'beach',        name: 'Mare & Spiaggia',   emoji: '🏖️', desc: 'Sole, sabbia e acqua' },
    { id: 'club',         name: 'Club & Serata',     emoji: '🎧', desc: 'Fino alle 6 di mattina' },
    { id: 'trekking',     name: 'Trekking',          emoji: '⛰️', desc: 'Sudore e panorami' },
    { id: 'quiz',         name: 'Quiz Night',        emoji: '🧠', desc: 'Competizione amichevole' },
    { id: 'escape',       name: 'Escape Room',       emoji: '🔐', desc: 'Sfida la tua mente' },
    { id: 'brunch_out',   name: 'Brunch',            emoji: '🥞', desc: 'Colazione abbondante di domenica' },
    { id: 'roof_out',     name: 'Rooftop',           emoji: '🌃', desc: 'Cocktail e vista città' },
    { id: 'mercato_out',  name: 'Mercato & Fiera',   emoji: '🛍️', desc: 'Street food e artigianato' },
    { id: 'spettacolo',   name: 'Spettacolo & Show', emoji: '🎪', desc: 'Teatro, circo, cabaret' },
    { id: 'street_out',   name: 'Street Food Tour',  emoji: '🌮', desc: 'Mangiare camminando' },
    { id: 'spa_out',      name: 'Spa Day',           emoji: '♨️', desc: 'Relax totale' },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  AVAILABILITY
  // ══════════════════════════════════════════════════════════════════════════
  availability: [
    { id: 'weekday-morning', name: 'Lun-Ven Mattina',  icon: 'sunny',        emoji: '🌅', desc: '8:00 - 13:00' },
    { id: 'weekday-lunch',   name: 'Lun-Ven Pranzo',   icon: 'restaurant',   emoji: '🍽️', desc: '12:00 - 14:00' },
    { id: 'weekday-evening', name: 'Lun-Ven Sera',     icon: 'moon',         emoji: '🌆', desc: '18:00 - 23:00' },
    { id: 'weekday-night',   name: 'Lun-Ven Notte',    icon: 'star',         emoji: '🌃', desc: '23:00 in poi' },
    { id: 'weekend-day',     name: 'Weekend Giorno',   icon: 'partly-sunny', emoji: '☀️', desc: 'Sabato e domenica di giorno' },
    { id: 'weekend-night',   name: 'Weekend Notte',    icon: 'star',         emoji: '🌙', desc: 'Sabato e domenica sera/notte' },
    { id: 'saturday-only',   name: 'Solo Sabato',      icon: 'calendar',     emoji: '🗓️', desc: 'Il mio giorno libero' },
    { id: 'sunday-only',     name: 'Solo Domenica',    icon: 'calendar',     emoji: '🌞', desc: 'La domenica è sacra' },
    { id: 'flexible',        name: 'Flessibile',       icon: 'shuffle',      emoji: '🔀', desc: 'Mi adatto a qualsiasi orario' },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  GROUP PREFERENCE
  // ══════════════════════════════════════════════════════════════════════════
  groupPreference: [
    { id: 'solo',   name: 'Solo 1:1',       emoji: '🫂', desc: 'Preferisco incontri individuali' },
    { id: 'small',  name: 'Piccolo 2-5',   emoji: '👫', desc: 'Intimo e autentico' },
    { id: 'medium', name: 'Medio 6-10',    emoji: '👥', desc: 'Il gruppo ideale' },
    { id: 'large',  name: 'Grande 10-20',  emoji: '🎉', desc: 'Più siamo, più ci divertiamo' },
    { id: 'mega',   name: 'Mega 20+',      emoji: '🏟️', desc: 'Amo la folla' },
    { id: 'any',    name: 'Non importa',   emoji: '🤷', desc: 'L\'importante è uscire' },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  MEETING FREQUENCY
  // ══════════════════════════════════════════════════════════════════════════
  meetingFrequency: [
    { id: 'rare',       name: 'Raramente',      emoji: '🌑', desc: '1-2 volte al mese max' },
    { id: 'sometimes',  name: 'A volte',        emoji: '🌗', desc: 'Una volta a settimana' },
    { id: 'often',      name: 'Spesso',         emoji: '🌕', desc: '2-3 volte a settimana' },
    { id: 'always',     name: 'Ogni giorno',    emoji: '⚡', desc: 'Sempre disponibile' },
    { id: 'seasonal',   name: 'Stagionale',     emoji: '🍂', desc: 'Dipende dal periodo' },
    { id: 'spontaneous',name: 'All\'ultimo',    emoji: '💥', desc: 'Decido il giorno stesso' },
  ],

  // ══════════════════════════════════════════════════════════════════════════
  //  BUDGET
  // ══════════════════════════════════════════════════════════════════════════
  budget: [
    { id: 'free',     name: 'Gratis',       emoji: '🆓', desc: 'Solo esperienze gratuite',             color: '#34D399' },
    { id: 'low',      name: 'Economico',    emoji: '🌱', desc: '< €20 a uscita',                       color: '#10B981' },
    { id: 'medium',   name: 'Moderato',     emoji: '⚖️', desc: '€20–50 a uscita',                      color: '#FBBF24' },
    { id: 'high',     name: 'Premium',      emoji: '💎', desc: '> €50, qualità prima di tutto',        color: '#8B5CF6' },
    { id: 'flexible', name: 'Flessibile',   emoji: '🤷', desc: 'Dipende dall\'occasione e dall\'umore', color: '#6366F1' },
    { id: 'splurge',  name: 'No Limits',    emoji: '🤑', desc: 'Per le serate speciali non guardo',    color: '#F59E0B' },
  ],
};

// ─── Cache ────────────────────────────────────────────────────────────────────

let _cache: AppPreferences | null = null;
let _cacheTime = 0;
const CACHE_TTL = 30 * 60 * 1000;

// ─── API ──────────────────────────────────────────────────────────────────────

export const fetchPreferences = async (): Promise<AppPreferences> => {
  const now = Date.now();
  if (_cache && now - _cacheTime < CACHE_TTL) return _cache;
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'preferences'));
    if (snap.exists()) {
      _cache = snap.data() as AppPreferences;
      _cacheTime = now;
      return _cache;
    }
    console.warn('[prefs] documento non trovato, uso default');
    return DEFAULT_PREFERENCES;
  } catch (e) {
    console.error('[prefs] errore lettura, fallback locale:', e);
    return DEFAULT_PREFERENCES;
  }
};

export const seedPreferences = async (): Promise<void> => {
  await setDoc(doc(db, 'appConfig', 'preferences'), DEFAULT_PREFERENCES);
  _cache = DEFAULT_PREFERENCES;
  _cacheTime = Date.now();
  console.log('✅ Preferences seeded!');
};

export const invalidatePreferencesCache = () => { _cache = null; _cacheTime = 0; };

// ─── Hook ─────────────────────────────────────────────────────────────────────

export const usePreferences = () => {
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetchPreferences().then(setPrefs).finally(() => setLoading(false));
  }, []);
  return { prefs, loading };
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const getValidIds = (prefs: AppPreferences, field: keyof Omit<AppPreferences, 'interestCategories'>): Set<string> =>
  new Set((prefs[field] as PrefItem[]).map(i => i.id));

export const getAllCategoryOptions = (prefs: AppPreferences): PrefItem[] =>
  prefs.interestCategories.flatMap(cat => cat.options.map(o => ({ ...o, category: cat.id })));

export const getPrefById = (prefs: AppPreferences, id: string): PrefItem | undefined =>
  getAllCategoryOptions(prefs).find(o => o.id === id);

export const resolveItems = (prefs: AppPreferences, ids: string[]): PrefItem[] =>
  ids.map(id => getPrefById(prefs, id) || (prefs.interests.find(i => i.id === id)) || { id, name: id, emoji: '❓' });