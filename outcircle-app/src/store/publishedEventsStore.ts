// src/store/publishedEventsStore.ts
// Store Zustand per gli eventi pubblicati dai gruppi durante la generazione itinerari
// Condiviso tra NearbyEventsScreen, TonightScreen e LocalModeScreen

import { create } from 'zustand';

export interface PublishedEvent {
  id: string;
  title: string;
  description: string;
  emoji: string;
  stopType: 'bar' | 'restaurant' | 'activity' | 'park' | 'venue' | 'other';
  place: string;
  address: string;
  // Location per LocalMode
  latitude: number;
  longitude: number;
  distanceKm: number;
  // Timing
  date: string;
  startTime: string;
  // Gruppo
  groupName: string;
  groupEmoji: string;
  organizerName: string;
  organizerTrust?: number;
  // Partecipanti
  attendeesCount: number;
  maxAttendees: number;
  // Visibilità
  isPublic: boolean;
  isFree: boolean;
  // Meta
  itineraryTitle: string;
  publishedAt: Date;
  isJoined: boolean;
}

interface PublishedEventsState {
  events: PublishedEvent[];
  publishEvent: (event: Omit<PublishedEvent, 'id' | 'publishedAt' | 'isJoined'>) => void;
  toggleJoin: (eventId: string) => void;
  getEventsInRadius: (lat: number, lon: number, radiusKm: number) => PublishedEvent[];
  getTonightEvents: () => PublishedEvent[];
}

// Haversine inline
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(lat2 - lat1), dLon = toR(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toR(lat1))*Math.cos(toR(lat2))*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

export const usePublishedEventsStore = create<PublishedEventsState>((set, get) => ({
  events: [],

  publishEvent: (eventData) => {
    const newEvent: PublishedEvent = {
      ...eventData,
      id: `pub_${Date.now()}_${Math.random().toString(36).substr(2,6)}`,
      publishedAt: new Date(),
      isJoined: false,
    };
    set(state => ({ events: [newEvent, ...state.events] }));
  },

  toggleJoin: (eventId) => {
    set(state => ({
      events: state.events.map(e =>
        e.id === eventId
          ? { ...e, isJoined: !e.isJoined, attendeesCount: e.isJoined ? e.attendeesCount - 1 : e.attendeesCount + 1 }
          : e
      ),
    }));
  },

  getEventsInRadius: (lat, lon, radiusKm) => {
    return get().events.filter(e => {
      const dist = haversineKm(lat, lon, e.latitude, e.longitude);
      return dist <= radiusKm;
    });
  },

  getTonightEvents: () => {
    return get().events.filter(e => e.date === 'Stasera' || e.date === 'Oggi');
  },
}));
