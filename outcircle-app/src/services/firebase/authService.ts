// authService.ts — CON email verification, cambio email e password con conferma

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  deleteUser,
  sendPasswordResetEmail,
  sendEmailVerification,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  verifyBeforeUpdateEmail,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './config';
import { setOffline } from '@services/chat/presenceService';
import type { User } from '@types';

export interface WizardRegistrationData {
  displayName: string;
  email: string;
  password: string;
  username: string;
  avatarUrl: string;
  age: number;
  gender: 'male' | 'female' | 'non-binary' | 'other' | '';
  bio: string;
  interests: string[];
  lifestyle: string[];
  socialEnergy: 'introvert' | 'ambivert' | 'extrovert' | '';
  weekendVibe: 'relaxed' | 'adventurous' | 'spontaneous' | 'planner' | '';
  lookingFor: string[];
  groupPreference: 'small' | 'medium' | 'large' | 'any' | '';
  meetingFrequency: 'rare' | 'sometimes' | 'often' | 'always' | '';
  outingTypes: string[];
  budget: 'low' | 'medium' | 'high' | 'flexible' | '';
  availability: string[];
  location: { latitude: number; longitude: number; city: string } | null;
  maxDistanceKm: number;
}

class AuthServiceClass {

  // ── Login ─────────────────────────────────────────────────────────────────
  // Non gestiamo più emailVerified qui: onAuthStateChanged in App.tsx
  // controlla emailVerified e mostra EmailVerificationScreen se necessario.
  async login(email: string, password: string): Promise<FirebaseUser> {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    return userCredential.user;
  }

  // ── Registrazione wizard completa ─────────────────────────────────────────
  async registerWizard(wizardData: WizardRegistrationData): Promise<FirebaseUser> {
    let firebaseUser: FirebaseUser | null = null;

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        wizardData.email,
        wizardData.password
      );
      firebaseUser = userCredential.user;

      await setDoc(doc(db, 'users', firebaseUser.uid), {
        id: firebaseUser.uid,
        email: wizardData.email,
        displayName: wizardData.displayName,
        displayNameLower: (wizardData.displayName || '').toLowerCase().trim(),
        username: wizardData.username.toLowerCase(),
        avatarUrl: wizardData.avatarUrl || '',
        age: wizardData.age,
        gender: wizardData.gender,
        bio: wizardData.bio,
        interests:        wizardData.interests,
        lifestyle:        wizardData.lifestyle,
        socialEnergy:     wizardData.socialEnergy,
        weekendVibe:      wizardData.weekendVibe,
        lookingFor:       wizardData.lookingFor,
        groupPreference:  wizardData.groupPreference,
        meetingFrequency: wizardData.meetingFrequency,
        outingTypes:      wizardData.outingTypes,
        budget:           wizardData.budget,
        availability:     wizardData.availability,
        location:         wizardData.location,
        maxDistanceKm:    wizardData.maxDistanceKm,
        badges: [],
        connections: [],
        groups: [],
        outings: [],
        upcomingOutings: [],
        pastOutings: [],
        personality: [],
        completedMissions: [],
        pendingRequests: [],
        blockedUsers: [],
        matches: [],
        members: [],
        trustScore: 50,
        isActive: true,
        onboardingCompleted: true,
        createdAt: serverTimestamp(),
        lastActive: serverTimestamp(),
      });

      // Invia email di verifica
      await sendEmailVerification(firebaseUser);

      // NON fare signOut qui — lo fa handleRegister dopo aver impostato emailSent=true
      // Un signOut immediato triggera onAuthStateChanged e resetta la navigazione
      // prima che la schermata di verifica venga mostrata

      return firebaseUser;

    } catch (error) {
      if (firebaseUser) {
        try { await deleteUser(firebaseUser); } catch {}
      }
      throw error;
    }
  }

  // ── Registrazione semplice (legacy) ──────────────────────────────────────
  async register(email: string, password: string, displayName: string): Promise<FirebaseUser> {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    try {
      await setDoc(doc(db, 'users', user.uid), {
        id: user.uid, email, displayName,
        displayNameLower: displayName.toLowerCase().trim(),
        username: displayName.toLowerCase().replace(/\s+/g, '_'),
        avatarUrl: '', bio: '', age: 25, gender: '',
        interests: [], badges: [], connections: [], groups: [], outings: [],
        upcomingOutings: [], pastOutings: [], personality: [],
        completedMissions: [], pendingRequests: [], blockedUsers: [], matches: [],
        trustScore: 50, isActive: true,
        createdAt: serverTimestamp(), lastActive: serverTimestamp(),
      });
      await sendEmailVerification(user);
      await signOut(auth);
    } catch (error) {
      await deleteUser(user);
      throw error;
    }
    return user;
  }

  async logout(): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (uid) await setOffline(uid).catch(() => {});
    await signOut(auth);
  }

  async getUserProfile(uid: string): Promise<User | null> {
    const userDoc = await getDoc(doc(db, 'users', uid));
    if (!userDoc.exists()) return null;
    const data = userDoc.data();
    return {
      id: userDoc.id,
      ...data,
      createdAt: data.createdAt?.toDate?.() || new Date(),
      lastActive: data.lastActive?.toDate?.() || new Date(),
    } as User;
  }

  onAuthStateChange(callback: (user: FirebaseUser | null) => void) {
    return onAuthStateChanged(auth, callback);
  }

  async sendPasswordReset(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  }

  // ── Riautentica con password corrente ─────────────────────────────────────
  async reauthenticate(currentPassword: string): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error('Nessun utente autenticato');
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
  }

  // ── Cambia password ───────────────────────────────────────────────────────
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error('Nessun utente autenticato');
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  }

  // ── Cambia email — invia link di verifica alla nuova email ────────────────
  async changeEmail(currentPassword: string, newEmail: string): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error('Nessun utente autenticato');
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    // Invia verifica alla nuova email; cambia solo dopo che l'utente clicca il link
    await verifyBeforeUpdateEmail(user, newEmail.trim().toLowerCase());
  }

  // ── Reinvia email di verifica ────────────────────────────────────────────
  async resendVerificationEmail(email: string, password: string): Promise<void> {
    // Login diretto senza controllo emailVerified
    const { user } = await signInWithEmailAndPassword(auth, email, password);
    if (!user.emailVerified) {
      await sendEmailVerification(user);
    }
    await signOut(auth);
  }
}

export const AuthService = new AuthServiceClass();
