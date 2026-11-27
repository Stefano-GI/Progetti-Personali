/**
 * normalizeProfile.ts
 * Utility condivisa per normalizzare i profili utente da Firestore.
 * Unica fonte di verità — elimina la duplicazione tra LoginScreen e RegisterWizardScreen.
 */

export const ARRAY_FIELDS = [
  'interests', 'badges', 'connections', 'groups', 'outings',
  'upcomingOutings', 'pastOutings', 'members', 'personality',
  'completedMissions', 'pendingRequests', 'blockedUsers', 'matches',
  'lifestyle', 'lookingFor', 'outingTypes', 'availability',
] as const;

/**
 * Converte campi Firestore che potrebbero essere oggetti (map) in array.
 * Optionally filtra i valori con un set di valori validi per campo.
 */
export function normalizeUserProfile(
  profile: any,
  validSets?: Record<string, Set<string>>,
): any {
  const normalized = { ...profile };

  for (const field of ARRAY_FIELDS) {
    if (!Array.isArray(normalized[field])) {
      normalized[field] =
        normalized[field] && typeof normalized[field] === 'object'
          ? Object.values(normalized[field])
          : [];
    }

    if (validSets?.[field]) {
      normalized[field] = (normalized[field] as any[])
        .map((v: any) => (typeof v === 'object' && v?.id ? v.id : v))
        .filter((v: any) => typeof v === 'string' && validSets![field].has(v));
    }
  }

  return normalized;
}
