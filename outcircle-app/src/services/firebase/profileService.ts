import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  serverTimestamp,
  Timestamp,
  onSnapshot,
  deleteDoc,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { db, storage } from './config';
import type { User, Interest, PersonalityType, SocialEnergy, UserStatus } from '@types';

// Collection reference
const USERS_COLLECTION = 'users';

/**
 * Utility: Converte vari formati di data in Date object
 * Gestisce: Timestamp Firestore, ISO strings, Date objects, undefined
 */
const convertToDate = (value: any): Date => {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  if (typeof value === 'string') return new Date(value);
  if (value.toDate && typeof value.toDate === 'function') return value.toDate();
  if (value.seconds) return new Date(value.seconds * 1000);
  return new Date();
};

/**
 * Utility: Pulisce oggetto da undefined/null
 */
const cleanObject = (obj: any): any => {
  const cleaned: any = {};
  Object.keys(obj).forEach(key => {
    const value = obj[key];
    if (value !== undefined && value !== null) {
      if (typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
        cleaned[key] = cleanObject(value);
      } else {
        cleaned[key] = value;
      }
    }
  });
  return cleaned;
};

/**
 * Utility: Converte Date in Timestamp
 */
const convertDatesToTimestamp = (obj: any): any => {
  const converted: any = {};
  Object.keys(obj).forEach(key => {
    const value = obj[key];
    if (value instanceof Date) {
      converted[key] = Timestamp.fromDate(value);
    } else if (typeof value === 'object' && !Array.isArray(value) && value !== null) {
      converted[key] = convertDatesToTimestamp(value);
    } else {
      converted[key] = value;
    }
  });
  return converted;
};

// ==================== CREATE ====================

/**
 * Crea un nuovo profilo utente in Firestore
 */
export const createUserProfile = async (
  userId: string,
  userData: Partial<User>
): Promise<void> => {
  try {
    const userRef = doc(db, USERS_COLLECTION, userId);
    
    // Verifica se esiste già
    const existingUser = await getDoc(userRef);
    if (existingUser.exists()) {
      console.log('⚠️ User profile already exists:', userId);
      return;
    }

    const newUser: Partial<User> = {
      id: userId,
      email: userData.email || '',
      displayName: userData.displayName || '',
      username: (userData.username || '').toLowerCase().trim(),
      displayNameLower: (userData.displayName || '').toLowerCase().trim(),
      bio: userData.bio || '',
      dateOfBirth: userData.dateOfBirth || new Date(2000, 0, 1),
      age: userData.age || 24,
      
      status: userData.status || 'looking_for_friends',
      personality: userData.personality || [],
      socialEnergy: userData.socialEnergy || 'medium',
      interests: userData.interests || [],
      
      ...(userData.location && { location: userData.location }),
      isLocationShared: !!userData.location,
      
      trustScore: 50,
      level: 1,
      badges: [],
      completedMissions: [],
      
      connections: [],
      groups: [],
      pendingRequests: [],
      
      isAvailableTonight: false,
      maxDistance: 10,
      preferredAgeRange: { min: 18, max: 100 },
      
      createdAt: new Date(),
      lastActive: new Date(),
      onboardingCompleted: userData.onboardingCompleted || false,
    };

    // Converti e pulisci
    const firestoreData = convertDatesToTimestamp(newUser);
    const cleanedData = cleanObject(firestoreData);

    await setDoc(userRef, cleanedData);

    console.log('✅ User profile created:', userId);
  } catch (error) {
    console.error('❌ Error creating user profile:', error);
    throw error;
  }
};

// ==================== READ ====================

/**
 * Recupera il profilo utente da Firestore
 */
export const getUserProfile = async (userId: string): Promise<User | null> => {
  try {
    const userRef = doc(db, USERS_COLLECTION, userId);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      console.log('❌ User not found:', userId);
      return null;
    }

    const data = userSnap.data();
    
    const user: User = {
      ...data,
      id: userSnap.id,
      dateOfBirth: convertToDate(data.dateOfBirth),
      createdAt: convertToDate(data.createdAt),
      lastActive: convertToDate(data.lastActive),
    } as User;

    return user;
  } catch (error) {
    console.error('❌ Error getting user profile:', error);
    throw error;
  }
};

/**
 * Recupera profili multipli per ID
 */
export const getUserProfiles = async (userIds: string[]): Promise<User[]> => {
  try {
    if (userIds.length === 0) return [];

    // getDoc paralleli invece di query con __name__ in [...]:
    // più compatibile con le Security Rules e non richiede indici.
    const snaps = await Promise.allSettled(
      userIds.map(id => getDoc(doc(db, USERS_COLLECTION, id)))
    );

    const users: User[] = [];
    snaps.forEach(result => {
      if (result.status === 'fulfilled' && result.value.exists()) {
        const data = result.value.data();
        users.push({
          ...data,
          id: result.value.id,
          dateOfBirth: convertToDate(data.dateOfBirth),
          createdAt:   convertToDate(data.createdAt),
          lastActive:  convertToDate(data.lastActive),
        } as User);
      }
    });

    return users;
  } catch (error) {
    console.error('❌ Error getting user profiles:', error);
    throw error;
  }
};

/**
 * Cerca utenti per username
 */
export const searchUsersByUsername = async (username: string): Promise<User[]> => {
  try {
    const searchTerm = username.toLowerCase().trim();
    const usersRef = collection(db, USERS_COLLECTION);
    const q = query(
      usersRef,
      where('username', '>=', searchTerm),
      where('username', '<=', searchTerm + '\uf8ff')
    );
    
    const snapshot = await getDocs(q);
    const users: User[] = [];

    snapshot.forEach((doc) => {
      const data = doc.data();
      users.push({
        ...data,
        id: doc.id,
        dateOfBirth: convertToDate(data.dateOfBirth),
        createdAt: convertToDate(data.createdAt),
        lastActive: convertToDate(data.lastActive),
      } as User);
    });

    return users;
  } catch (error) {
    console.error('❌ Error searching users:', error);
    throw error;
  }
};

// ==================== UPDATE ====================

/**
 * Aggiorna il profilo utente
 */
export const updateUserProfile = async (
  userId: string,
  updates: Partial<User>
): Promise<void> => {
  try {
    const userRef = doc(db, USERS_COLLECTION, userId);
    
    // Rimuovi campi che non devono essere aggiornati
    const { id, email, createdAt, ...safeUpdates } = updates as any;

    // Converti Date in Timestamp
    const firestoreUpdates = convertDatesToTimestamp(safeUpdates);
    
    // Pulisci undefined
    const cleanedUpdates = cleanObject(firestoreUpdates);
    
    // Aggiungi lastActive
    cleanedUpdates.lastActive = serverTimestamp();

    // Mantieni displayNameLower sincronizzato per la ricerca
    if (cleanedUpdates.displayName) {
      cleanedUpdates.displayNameLower = cleanedUpdates.displayName.toLowerCase().trim();
    }

    await updateDoc(userRef, cleanedUpdates);

    console.log('✅ User profile updated:', userId);
  } catch (error) {
    console.error('❌ Error updating user profile:', error);
    throw error;
  }
};

/**
 * Aggiorna solo informazioni base
 */
export const updateBasicInfo = async (
  userId: string,
  data: {
    displayName?: string;
    username?: string;
    bio?: string;
  }
): Promise<void> => {
  try {
    // Se cambia username, verifica che non sia già preso
    if (data.username) {
      const normalizedUsername = data.username.toLowerCase().trim();
      const usernameExists = await checkUsernameExists(normalizedUsername, userId);
      if (usernameExists) {
        throw new Error('Username già utilizzato');
      }
      data.username = normalizedUsername;
    }

    await updateUserProfile(userId, data);
  } catch (error) {
    console.error('❌ Error updating basic info:', error);
    throw error;
  }
};

/**
 * Aggiorna interessi
 */
export const updateInterests = async (
  userId: string,
  interests: Interest[]
): Promise<void> => {
  try {
    await updateUserProfile(userId, { interests });
  } catch (error) {
    console.error('❌ Error updating interests:', error);
    throw error;
  }
};

/**
 * Aggiorna personalità e energia sociale
 */
export const updatePersonality = async (
  userId: string,
  personality: PersonalityType,
  socialEnergy: SocialEnergy
): Promise<void> => {
  try {
    await updateUserProfile(userId, { personality, socialEnergy });
  } catch (error) {
    console.error('❌ Error updating personality:', error);
    throw error;
  }
};

/**
 * Aggiorna preferenze privacy
 */
export const updatePrivacySettings = async (
  userId: string,
  settings: {
    isLocationShared?: boolean;
    isAvailableTonight?: boolean;
    maxDistance?: number;
    preferredAgeRange?: { min: number; max: number };
  }
): Promise<void> => {
  try {
    await updateUserProfile(userId, settings);
  } catch (error) {
    console.error('❌ Error updating privacy settings:', error);
    throw error;
  }
};

/**
 * Aggiorna stato utente
 */
export const updateUserStatus = async (
  userId: string,
  status: UserStatus
): Promise<void> => {
  try {
    await updateUserProfile(userId, { status });
  } catch (error) {
    console.error('❌ Error updating user status:', error);
    throw error;
  }
};

/**
 * Aggiorna la posizione dell'utente su Firestore (chiamata ad ogni apertura di Scopri)
 */
export const updateUserLocation = async (
  userId: string,
  latitude: number,
  longitude: number,
): Promise<void> => {
  try {
    const userRef = doc(db, USERS_COLLECTION, userId);
    await updateDoc(userRef, {
      location: { latitude, longitude },
      isLocationShared: true,
      lastActive: serverTimestamp(),
    });
  } catch (error) {
    console.error('❌ Error updating user location:', error);
    // Non bloccare — silenzioso
  }
};

/**
 * Aggiorna last active
 */
export const updateLastActive = async (userId: string): Promise<void> => {
  try {
    const userRef = doc(db, USERS_COLLECTION, userId);
    await updateDoc(userRef, {
      lastActive: serverTimestamp(),
    });
  } catch (error) {
    console.error('❌ Error updating last active:', error);
    // Non lanciare errore, è solo tracking
  }
};

// ==================== AVATAR ====================

/**
 * Upload avatar immagine
 */
export const uploadAvatar = async (
  userId: string,
  imageUri: string
): Promise<string> => {
  try {
    // Converti immagine in blob
    const response = await fetch(imageUri);
    const blob = await response.blob();

    // Upload su Firebase Storage
    const timestamp = Date.now();
    const storageRef = ref(storage, `avatars/${userId}_${timestamp}.jpg`);
    await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });

    // Ottieni URL download
    const downloadURL = await getDownloadURL(storageRef);

    // Aggiorna profilo
    await updateUserProfile(userId, { avatarUrl: downloadURL });

    console.log('✅ Avatar uploaded:', downloadURL);
    return downloadURL;
  } catch (error) {
    console.error('❌ Error uploading avatar:', error);
    throw error;
  }
};

/**
 * Elimina avatar
 */
export const deleteAvatar = async (userId: string, avatarUrl?: string): Promise<void> => {
  try {
    if (avatarUrl) {
      // Estrai path da URL
      const path = avatarUrl.split('/o/')[1]?.split('?')[0];
      if (path) {
        const decodedPath = decodeURIComponent(path);
        const storageRef = ref(storage, decodedPath);
        await deleteObject(storageRef);
      }
    }
    
    // Rimuovi avatarUrl dal profilo
    const userRef = doc(db, USERS_COLLECTION, userId);
    await updateDoc(userRef, {
      avatarUrl: null,
      lastActive: serverTimestamp(),
    });
    
    console.log('✅ Avatar deleted');
  } catch (error) {
    console.error('❌ Error deleting avatar:', error);
    throw error;
  }
};

// ==================== HELPERS ====================

/**
 * Verifica se uno username esiste già
 */
export const checkUsernameExists = async (
  username: string,
  excludeUserId?: string
): Promise<boolean> => {
  try {
    const normalizedUsername = username.toLowerCase().trim();
    const usersRef = collection(db, USERS_COLLECTION);
    const q = query(
      usersRef,
      where('username', '==', normalizedUsername)
    );
    
    const snapshot = await getDocs(q);
    
    // Se esiste ed è un utente diverso
    if (!snapshot.empty) {
      const existingUserId = snapshot.docs[0].id;
      return existingUserId !== excludeUserId;
    }
    
    return false;
  } catch (error) {
    console.error('❌ Error checking username:', error);
    return false;
  }
};

/**
 * Calcola età da data di nascita
 */
export const calculateAge = (dateOfBirth: Date): number => {
  const today = new Date();
  const birthDate = new Date(dateOfBirth);
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();
  
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  
  return age;
};

/**
 * Completa onboarding
 */
export const completeOnboarding = async (userId: string): Promise<void> => {
  try {
    await updateUserProfile(userId, { onboardingCompleted: true });
  } catch (error) {
    console.error('❌ Error completing onboarding:', error);
    throw error;
  }
};

// ==================== CONNECTIONS ====================

/**
 * Aggiungi connessione
 */
export const addConnection = async (
  userId: string,
  connectionId: string
): Promise<void> => {
  try {
    const userRef = doc(db, USERS_COLLECTION, userId);
    const userSnap = await getDoc(userRef);
    
    if (userSnap.exists()) {
      const userData = userSnap.data();
      const connections = userData.connections || [];
      
      if (!connections.includes(connectionId)) {
        connections.push(connectionId);
        await updateDoc(userRef, { 
          connections,
          lastActive: serverTimestamp(),
        });
        console.log('✅ Connection added');
      }
    }
  } catch (error) {
    console.error('❌ Error adding connection:', error);
    throw error;
  }
};

/**
 * Rimuovi connessione
 */
export const removeConnection = async (
  userId: string,
  connectionId: string
): Promise<void> => {
  try {
    const userRef = doc(db, USERS_COLLECTION, userId);
    const userSnap = await getDoc(userRef);
    
    if (userSnap.exists()) {
      const userData = userSnap.data();
      const connections = userData.connections || [];
      
      const updatedConnections = connections.filter((id: string) => id !== connectionId);
      await updateDoc(userRef, { 
        connections: updatedConnections,
        lastActive: serverTimestamp(),
      });
      console.log('✅ Connection removed');
    }
  } catch (error) {
    console.error('❌ Error removing connection:', error);
    throw error;
  }
};

/**
 * Ottieni connessioni utente
 */
export const getUserConnections = async (userId: string): Promise<User[]> => {
  try {
    const user = await getUserProfile(userId);
    if (!user || !user.connections || user.connections.length === 0) {
      return [];
    }
    
    return await getUserProfiles(user.connections);
  } catch (error) {
    console.error('❌ Error getting user connections:', error);
    throw error;
  }
};

// ==================== DISCOVERY ====================

/**
 * Carica utenti reali per la schermata Scopri.
 * Mostra TUTTI gli utenti registrati (anche offline, anche senza onboarding completato),
 * escludendo solo l'utente corrente. Ordinati per lastActive.
 */
export const getDiscoverUsers = async (
  currentUserId: string,
  limitCount: number = 200
): Promise<User[]> => {
  try {
    // Scarica TUTTI gli utenti — nessun filtro lato Firestore.
    // Firestore non supporta ricerche full-text; il filtro viene fatto client-side.
    const snapshot = await getDocs(collection(db, USERS_COLLECTION));
    const users: User[] = [];

    snapshot.forEach((docSnap) => {
      if (docSnap.id === currentUserId) return;
      const data = docSnap.data();
      // Includi chiunque abbia un displayName (profilo minimo creato)
      if (!data.displayName) return;
      users.push({
        ...data,
        id: docSnap.id,
        dateOfBirth: convertToDate(data.dateOfBirth),
        createdAt:   convertToDate(data.createdAt),
        lastActive:  convertToDate(data.lastActive),
      } as User);
    });

    // Ordina: disponibili stasera → più recenti
    users.sort((a, b) => {
      if (a.isAvailableTonight && !b.isAvailableTonight) return -1;
      if (!a.isAvailableTonight && b.isAvailableTonight) return 1;
      const ta = a.lastActive instanceof Date ? a.lastActive.getTime() : 0;
      const tb = b.lastActive instanceof Date ? b.lastActive.getTime() : 0;
      return tb - ta;
    });

    return users.slice(0, limitCount);
  } catch (error) {
    console.error('❌ Error fetching discover users:', error);
    return [];
  }
};

// ==================== SEARCH ====================

/**
 * Cerca utenti per displayName o username (case-insensitive, prefix match).
 * Cerca prima per username, poi per displayName, unisce i risultati.
 */
export const searchAllUsers = async (
  searchTerm: string,
  currentUserId: string,
  limitCount: number = 100
): Promise<User[]> => {
  try {
    const term = searchTerm.toLowerCase().trim();
    if (term.length < 1) return [];

    // Scarica TUTTI gli utenti e filtra client-side.
    // Questo garantisce di trovare chiunque indipendentemente dai campi indicizzati.
    const snapshot = await getDocs(collection(db, USERS_COLLECTION));
    const results: User[] = [];

    snapshot.forEach((docSnap) => {
      if (docSnap.id === currentUserId) return;
      const data = docSnap.data();
      if (!data.displayName) return; // profilo incompleto

      const nameMatch = (data.displayName ?? '').toLowerCase().includes(term);
      const userMatch = (data.username ?? '').toLowerCase().includes(term);
      const nameLowerMatch = (data.displayNameLower ?? '').includes(term);

      if (nameMatch || userMatch || nameLowerMatch) {
        results.push({
          ...data,
          id: docSnap.id,
          dateOfBirth: convertToDate(data.dateOfBirth),
          createdAt:   convertToDate(data.createdAt),
          lastActive:  convertToDate(data.lastActive),
        } as User);
      }
    });

    // Ordina: match esatto username/displayName prima
    results.sort((a, b) => {
      const aExact = (a.username === term || a.displayName?.toLowerCase() === term) ? 1 : 0;
      const bExact = (b.username === term || b.displayName?.toLowerCase() === term) ? 1 : 0;
      if (bExact !== aExact) return bExact - aExact;
      const ta = a.lastActive instanceof Date ? a.lastActive.getTime() : 0;
      const tb = b.lastActive instanceof Date ? b.lastActive.getTime() : 0;
      return tb - ta;
    });

    return results.slice(0, limitCount);
  } catch (error) {
    console.error('❌ Error searching all users:', error);
    return [];
  }
};

// ==================== FRIEND REQUESTS ====================

const FRIEND_REQUESTS_COLLECTION = 'friendRequests';

/**
 * Invia una richiesta di amicizia
 */
export const sendFriendRequest = async (
  fromUserId: string,
  toUserId: string
): Promise<void> => {
  try {
    const reqId = `${fromUserId}_${toUserId}`;
    const reqRef = doc(db, FRIEND_REQUESTS_COLLECTION, reqId);

    // Usa setDoc CON merge:false (sovrascrittura totale).
    // Se il documento esiste già (es. {status:'removed'} da removeFriend),
    // la regola Firestore permette l'overwrite perché:
    //   - se doc ha fromUserId == me  → update permesso (sono il mittente)
    //   - se doc è parziale (no fromUserId) → update permesso (doc parziale)
    //   - se doc non esiste → create permessa (fromUserId == me)
    // In tutti i casi il documento risultante è COMPLETO con fromUserId e toUserId.
    await setDoc(reqRef, {
      fromUserId,
      toUserId,
      status: 'pending',
      createdAt: serverTimestamp(),
    });
    console.log('✅ Friend request sent');
  } catch (error) {
    console.error('❌ Error sending friend request:', error);
    throw error;
  }
};

/**
 * Annulla una richiesta di amicizia inviata
 */
export const cancelFriendRequest = async (
  fromUserId: string,
  toUserId: string
): Promise<void> => {
  try {
    const reqId = `${fromUserId}_${toUserId}`;
    const reqRef = doc(db, FRIEND_REQUESTS_COLLECTION, reqId);
    await updateDoc(reqRef, { status: 'cancelled' });
  } catch (error) {
    console.error('❌ Error cancelling friend request:', error);
    throw error;
  }
};

/**
 * Accetta una richiesta di amicizia e aggiunge connessione reciproca
 */
export const acceptFriendRequest = async (
  fromUserId: string,
  toUserId: string
): Promise<void> => {
  try {
    const reqId = `${fromUserId}_${toUserId}`;
    const reqRef = doc(db, FRIEND_REQUESTS_COLLECTION, reqId);
    await updateDoc(reqRef, { status: 'accepted' });
    // Aggiungi connessione reciproca
    await addConnection(fromUserId, toUserId);
    await addConnection(toUserId, fromUserId);
    console.log('✅ Friend request accepted');
  } catch (error) {
    console.error('❌ Error accepting friend request:', error);
    throw error;
  }
};

/**
 * Ottieni lo stato della richiesta di amicizia tra due utenti
 * Ritorna: 'none' | 'sent' | 'received' | 'friends'
 */
export const getFriendRequestStatus = async (
  currentUserId: string,
  otherUserId: string
): Promise<'none' | 'sent' | 'received' | 'friends'> => {
  try {
    // Controlla se sono già amici (connections)
    const userDoc = await getDoc(doc(db, USERS_COLLECTION, currentUserId));
    if (userDoc.exists()) {
      const connections: string[] = userDoc.data().connections ?? [];
      if (connections.includes(otherUserId)) return 'friends';
    }

    // Controlla richiesta inviata
    const sentSnap = await getDoc(doc(db, FRIEND_REQUESTS_COLLECTION, `${currentUserId}_${otherUserId}`));
    if (sentSnap.exists() && sentSnap.data().status === 'pending') return 'sent';

    // Controlla richiesta ricevuta
    const recvSnap = await getDoc(doc(db, FRIEND_REQUESTS_COLLECTION, `${otherUserId}_${currentUserId}`));
    if (recvSnap.exists() && recvSnap.data().status === 'pending') return 'received';

    return 'none';
  } catch (error) {
    console.error('❌ Error getting friend request status:', error);
    return 'none';
  }
};

/**
 * Carica gli amici (connections) dell'utente come oggetti User
 */
export const getFriends = async (userId: string): Promise<User[]> => {
  try {
    const userDoc = await getDoc(doc(db, USERS_COLLECTION, userId));
    if (!userDoc.exists()) return [];
    const connections: string[] = userDoc.data().connections ?? [];
    if (connections.length === 0) return [];
    return await getUserProfiles(connections);
  } catch (error) {
    console.error('❌ Error getting friends:', error);
    return [];
  }
};

/**
 * Carica le richieste di amicizia pendenti ricevute
 */
export const getPendingFriendRequests = async (userId: string): Promise<{ fromUserId: string; createdAt: Date }[]> => {
  try {
    const q = query(
      collection(db, FRIEND_REQUESTS_COLLECTION),
      where('toUserId', '==', userId),
      where('status', '==', 'pending')
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({
      fromUserId: d.data().fromUserId,
      createdAt: convertToDate(d.data().createdAt),
    }));
  } catch (error) {
    console.error('❌ Error getting pending friend requests:', error);
    return [];
  }
};

/**
 * Rifiuta una richiesta di amicizia ricevuta
 */
export const rejectFriendRequest = async (
  fromUserId: string,
  toUserId: string
): Promise<void> => {
  try {
    const reqId = `${fromUserId}_${toUserId}`;
    const reqRef = doc(db, FRIEND_REQUESTS_COLLECTION, reqId);
    await updateDoc(reqRef, { status: 'rejected' });
    console.log('✅ Friend request rejected');
  } catch (error) {
    console.error('❌ Error rejecting friend request:', error);
    throw error;
  }
};

/**
 * Listener real-time: richieste di amicizia pendenti ricevute
 */
export const subscribeToPendingRequests = (
  userId: string,
  onUpdate: (requests: { fromUserId: string; createdAt: Date }[]) => void
): (() => void) => {
  const q = query(
    collection(db, FRIEND_REQUESTS_COLLECTION),
    where('toUserId', '==', userId),
    where('status', '==', 'pending')
  );
  return onSnapshot(q, (snap) => {
    const requests = snap.docs.map(d => ({
      fromUserId: d.data().fromUserId as string,
      createdAt: convertToDate(d.data().createdAt),
    }));
    onUpdate(requests);
  }, (err) => {
    console.error('[profileService] subscribeToPendingRequests:', err);
  });
};

/**
 * Listener real-time: lista amici (connections) con profili completi
 */
export const subscribeToFriends = (
  userId: string,
  onUpdate: (friends: User[]) => void
): (() => void) => {
  // Ascolta il documento utente per cambiamenti nella lista connections
  const userRef = doc(db, USERS_COLLECTION, userId);
  let innerUnsub: (() => void) | null = null;

  const outerUnsub = onSnapshot(userRef, async (snap) => {
    if (!snap.exists()) { onUpdate([]); return; }
    const connections: string[] = snap.data().connections ?? [];
    if (connections.length === 0) { onUpdate([]); return; }
    // Carica profili
    try {
      const friends = await getUserProfiles(connections);
      onUpdate(friends);
    } catch (e) {
      console.error('[profileService] subscribeToFriends getUserProfiles:', e);
    }
  }, (err) => {
    console.error('[profileService] subscribeToFriends:', err);
  });

  return () => {
    outerUnsub();
    innerUnsub?.();
  };
};


// ==================== MIGRATION ====================

/**
 * Migra gli utenti esistenti aggiungendo displayNameLower.
 * Da chiamare UNA SOLA VOLTA all'avvio dell'app (es. nel AppNavigator).
 * Scrive solo se il campo manca, è idempotente.
 */
export const migrateDisplayNameLower = async (): Promise<void> => {
  try {
    const snapshot = await getDocs(collection(db, USERS_COLLECTION));
    const promises: Promise<void>[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      // Scrivi solo se ha displayName ma non ha ancora displayNameLower
      if (data.displayName && !data.displayNameLower) {
        promises.push(
          updateDoc(doc(db, USERS_COLLECTION, docSnap.id), {
            displayNameLower: data.displayName.toLowerCase().trim(),
          })
        );
      }
    });
    if (promises.length > 0) {
      await Promise.all(promises);
      console.log(`✅ Migrated displayNameLower for ${promises.length} users`);
    }
  } catch (error) {
    console.error('❌ Error migrating displayNameLower:', error);
  }
};

// ==================== EXPORT ====================

export const ProfileService = {
  // Create
  createUserProfile,
  
  // Read
  getUserProfile,
  getUserProfiles,
  searchUsersByUsername,
  searchAllUsers,
  getDiscoverUsers,
  
  // Update
  updateUserProfile,
  updateBasicInfo,
  updateInterests,
  updatePersonality,
  updatePrivacySettings,
  updateUserStatus,
  updateLastActive,
  
  // Avatar
  uploadAvatar,
  deleteAvatar,
  
  // Helpers
  checkUsernameExists,
  calculateAge,
  completeOnboarding,
  
  // Connections
  addConnection,
  removeConnection,
  getUserConnections,

  // Friend Requests
  sendFriendRequest,
  cancelFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  getFriendRequestStatus,
  getFriends,
  getPendingFriendRequests,

  // Real-time listeners
  subscribeToPendingRequests,
  subscribeToFriends,
  migrateDisplayNameLower,
};