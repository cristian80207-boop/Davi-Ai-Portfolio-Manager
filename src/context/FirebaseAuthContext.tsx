import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import type { UserProfile } from '../types/compliance';

interface FirebaseAuthContextValue {
  user: User | null;
  userProfile: UserProfile | null;
  authReady: boolean;
  firestoreConnected: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | undefined>(undefined);

export function FirebaseAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firestoreConnected, setFirestoreConnected] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    testConnection().then((ok) => {
      if (active) setFirestoreConnected(ok);
    });

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;
      setUser(firebaseUser);
      setAuthError(null);

      if (!firebaseUser) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      const userPath = `users/${firebaseUser.uid}`;
      const userRef = doc(db, 'users', firebaseUser.uid);

      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          if (active) setUserProfile(snap.data() as UserProfile);
        } else {
          const payload = {
            uid: firebaseUser.uid,
            email: (firebaseUser.email || 'user@example.com').slice(0, 254),
            displayName: (firebaseUser.displayName || 'Portfolio Manager').slice(0, 120),
            role: 'manager' as const,
            organization: 'Dav I Housing Portfolio',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, payload);
          const created = await getDoc(userRef);
          if (active && created.exists()) {
            setUserProfile(created.data() as UserProfile);
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      } finally {
        if (active) setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Google sign-in failed.';
      setAuthError(msg);
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  return (
    <FirebaseAuthContext.Provider
      value={{
        user,
        userProfile,
        authReady,
        firestoreConnected,
        authError,
        signInWithGoogle,
        signOutUser,
      }}
    >
      {children}
    </FirebaseAuthContext.Provider>
  );
}

export function useFirebaseAuth() {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseAuthProvider');
  }
  return ctx;
}
