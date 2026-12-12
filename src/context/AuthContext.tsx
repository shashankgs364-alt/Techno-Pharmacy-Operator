import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  auth,
  formatErrorForUser,
  testConnection,
} from '../lib/firebase';
import { OWNER_ADMIN_EMAIL, OperatorRole } from '../types/pharmacy';

export type AuthStatus =
  | 'loading'
  | 'unauthenticated'
  | 'unverified'
  | 'unauthorized'
  | 'authorized'
  | 'error';

interface AuthContextValue {
  user: User | null;
  email: string;
  role: OperatorRole | null;
  isAdmin: boolean;
  status: AuthStatus;
  authError: string | null;
  connectionError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshAuthAndAccess: () => Promise<void>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
  retryConnection: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<OperatorRole | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [authError, setAuthError] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const checkConnectivity = useCallback(async () => {
    const result = await testConnection();
    if (!result.ok) {
      setConnectionError(result.error || 'Unable to connect to Firestore.');
    } else {
      setConnectionError(null);
    }
  }, []);

  const verifyOperatorAccess = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      setUser(null);
      setRole(null);
      setStatus('unauthenticated');
      return;
    }

    setUser(firebaseUser);

    const normalizedEmail = (firebaseUser.email || '').trim().toLowerCase();
    if (!normalizedEmail || normalizedEmail !== OWNER_ADMIN_EMAIL) {
      setRole(null);
      setStatus('unauthorized');
      setAuthError(null);
      return;
    }

    if (!firebaseUser.emailVerified) {
      setRole(null);
      setStatus('unverified');
      return;
    }

    setRole('admin');
    setStatus('authorized');
    setAuthError(null);
  }, []);

  useEffect(() => {
    void checkConnectivity();
    const handleOnline = () => {
      void checkConnectivity();
    };
    window.addEventListener('online', handleOnline);
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setStatus('loading');
      void verifyOperatorAccess(firebaseUser);
    });
    return () => {
      window.removeEventListener('online', handleOnline);
      unsubscribe();
    };
  }, [checkConnectivity, verifyOperatorAccess]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (error) {
      setAuthError(formatErrorForUser(error));
      throw error;
    }
  }, []);

  const signInWithEmail = useCallback(async (emailInput: string, password: string) => {
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, emailInput.trim(), password);
    } catch (error) {
      setAuthError(formatErrorForUser(error));
      throw error;
    }
  }, []);

  const signUpWithEmail = useCallback(async (emailInput: string, password: string) => {
    setAuthError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, emailInput.trim(), password);
      if (cred.user && !cred.user.emailVerified) {
        await sendEmailVerification(cred.user);
      }
    } catch (error) {
      setAuthError(formatErrorForUser(error));
      throw error;
    }
  }, []);

  const sendResetPassword = useCallback(async (emailInput: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, emailInput.trim());
    } catch (error) {
      setAuthError(formatErrorForUser(error));
      throw error;
    }
  }, []);

  const resendVerification = useCallback(async () => {
    setAuthError(null);
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (error) {
      setAuthError(formatErrorForUser(error));
      throw error;
    }
  }, []);

  const refreshAuthAndAccess = useCallback(async () => {
    setAuthError(null);
    if (!auth.currentUser) {
      setStatus('unauthenticated');
      return;
    }
    setStatus('loading');
    try {
      await auth.currentUser.reload();
      // Force token refresh so email_verified claim updates immediately for Firestore rules
      await auth.currentUser.getIdToken(true);
      await verifyOperatorAccess(auth.currentUser);
    } catch (error) {
      setAuthError(formatErrorForUser(error));
      setStatus('error');
    }
  }, [verifyOperatorAccess]);

  const logout = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const email = (user?.email || '').trim().toLowerCase();
  const isAdmin = email === OWNER_ADMIN_EMAIL;

  return (
    <AuthContext.Provider
      value={{
        user,
        email,
        role,
        isAdmin,
        status,
        authError,
        connectionError,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendResetPassword,
        resendVerification,
        refreshAuthAndAccess,
        logout,
        clearAuthError,
        retryConnection: checkConnectivity,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
