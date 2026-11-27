/**
 * avatarColors.ts
 * Palette e funzione pal() condivisa — elimina la duplicazione
 * tra ChatDetailScreen, ChatListScreen e altri file.
 */

export const AVATAR_PALETTE: [string, string][] = [
  ['#4C1D95', '#7C3AED'],
  ['#1E3A8A', '#3B82F6'],
  ['#065F46', '#10B981'],
  ['#7F1D1D', '#EF4444'],
  ['#78350F', '#F59E0B'],
  ['#1E3A5F', '#60A5FA'],
  ['#581C87', '#9333EA'],
  ['#134E4A', '#14B8A6'],
];

/** Restituisce una coppia di colori gradiente deterministici basati sull'id. */
export function pal(id: string): [string, string] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = id.charCodeAt(i) + ((h << 5) - h);
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length];
}
