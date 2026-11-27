import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@store';
import { ProfileService } from '@services/firebase/profileService';
import type { User, Interest, PersonalityType, SocialEnergy, UserStatus } from '@types';

/**
 * Hook personalizzato per gestire il profilo utente con Firebase
 */
export const useProfile = () => {
  const { user, updateUser, setUser } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Carica il profilo utente da Firebase
   */
  const loadProfile = useCallback(async (userId: string) => {
    try {
      setLoading(true);
      setError(null);
      
      const profile = await ProfileService.getUserProfile(userId);
      
      if (profile) {
        setUser(profile);
      }
      
      return profile;
    } catch (err: any) {
      setError(err.message || 'Errore nel caricamento del profilo');
      console.error('Error loading profile:', err);
      return null;
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  /**
   * Aggiorna informazioni base
   */
  const updateBasicInfo = useCallback(async (data: {
    displayName?: string;
    username?: string;
    bio?: string;
  }) => {
    if (!user?.id) {
      setError('Utente non autenticato');
      return false;
    }

    try {
      setLoading(true);
      setError(null);

      await ProfileService.updateBasicInfo(user.id, data);
      
      // Aggiorna store locale
      updateUser(data);
      
      return true;
    } catch (err: any) {
      setError(err.message || 'Errore nell\'aggiornamento');
      console.error('Error updating basic info:', err);
      return false;
    } finally {
      setLoading(false);
    }
  }, [user?.id, updateUser]);

  /**
   * Aggiorna interessi
   */
  const updateInterests = useCallback(async (interests: Interest[]) => {
    if (!user?.id) {
      setError('Utente non autenticato');
      return false;
    }

    try {
      setLoading(true);
      setError(null);

      await ProfileService.updateInterests(user.id, interests);
      
      updateUser({ interests });
      
      return true;
    } catch (err: any) {
      setError(err.message || 'Errore nell\'aggiornamento degli interessi');
      return false;
    } finally {
      setLoading(false);
    }
  }, [user?.id, updateUser]);

  /**
   * Aggiorna personalità
   */
  const updatePersonality = useCallback(async (
    personality: PersonalityType,
    socialEnergy: SocialEnergy
  ) => {
    if (!user?.id) {
      setError('Utente non autenticato');
      return false;
    }

    try {
      setLoading(true);
      setError(null);

      await ProfileService.updatePersonality(user.id, personality, socialEnergy);
      
      updateUser({ personality, socialEnergy });
      
      return true;
    } catch (err: any) {
      setError(err.message || 'Errore nell\'aggiornamento della personalità');
      return false;
    } finally {
      setLoading(false);
    }
  }, [user?.id, updateUser]);

  /**
   * Aggiorna preferenze privacy
   */
  const updatePrivacySettings = useCallback(async (settings: {
    isLocationShared?: boolean;
    isAvailableTonight?: boolean;
    maxDistance?: number;
    preferredAgeRange?: { min: number; max: number };
  }) => {
    if (!user?.id) {
      setError('Utente non autenticato');
      return false;
    }

    try {
      setLoading(true);
      setError(null);

      await ProfileService.updatePrivacySettings(user.id, settings);
      
      updateUser(settings);
      
      return true;
    } catch (err: any) {
      setError(err.message || 'Errore nell\'aggiornamento delle preferenze');
      return false;
    } finally {
      setLoading(false);
    }
  }, [user?.id, updateUser]);

  /**
   * Aggiorna stato utente
   */
  const updateStatus = useCallback(async (status: UserStatus) => {
    if (!user?.id) {
      setError('Utente non autenticato');
      return false;
    }

    try {
      setLoading(true);
      setError(null);

      await ProfileService.updateUserStatus(user.id, status);
      
      updateUser({ status });
      
      return true;
    } catch (err: any) {
      setError(err.message || 'Errore nell\'aggiornamento dello stato');
      return false;
    } finally {
      setLoading(false);
    }
  }, [user?.id, updateUser]);

  /**
   * Upload avatar
   */
  const uploadAvatar = useCallback(async (imageUri: string) => {
    if (!user?.id) {
      setError('Utente non autenticato');
      return null;
    }

    try {
      setLoading(true);
      setError(null);

      const avatarUrl = await ProfileService.uploadAvatar(user.id, imageUri);
      
      updateUser({ avatarUrl });
      
      return avatarUrl;
    } catch (err: any) {
      setError(err.message || 'Errore nell\'upload dell\'avatar');
      return null;
    } finally {
      setLoading(false);
    }
  }, [user?.id, updateUser]);

  /**
   * Elimina avatar
   */
  const deleteAvatar = useCallback(async () => {
    if (!user?.id) {
      setError('Utente non autenticato');
      return false;
    }

    try {
      setLoading(true);
      setError(null);

      await ProfileService.deleteAvatar(user.id);
      
      updateUser({ avatarUrl: undefined });
      
      return true;
    } catch (err: any) {
      setError(err.message || 'Errore nell\'eliminazione dell\'avatar');
      return false;
    } finally {
      setLoading(false);
    }
  }, [user?.id, updateUser]);

  /**
   * Verifica disponibilità username
   */
  const checkUsername = useCallback(async (username: string): Promise<boolean> => {
    try {
      const exists = await ProfileService.checkUsernameExists(username, user?.id);
      return !exists; // Ritorna true se disponibile
    } catch (err) {
      console.error('Error checking username:', err);
      return false;
    }
  }, [user?.id]);

  /**
   * Aggiorna last active (chiamato automaticamente)
   */
  useEffect(() => {
    if (user?.id) {
      ProfileService.updateLastActive(user.id);
      
      // Aggiorna ogni 5 minuti
      const interval = setInterval(() => {
        ProfileService.updateLastActive(user.id);
      }, 5 * 60 * 1000);

      return () => clearInterval(interval);
    }
  }, [user?.id]);

  return {
    // State
    user,
    loading,
    error,
    
    // Actions
    loadProfile,
    updateBasicInfo,
    updateInterests,
    updatePersonality,
    updatePrivacySettings,
    updateStatus,
    uploadAvatar,
    deleteAvatar,
    checkUsername,
    
    // Helpers
    clearError: () => setError(null),
  };
};