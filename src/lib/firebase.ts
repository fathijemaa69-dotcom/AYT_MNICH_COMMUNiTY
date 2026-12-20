import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const SESSION_STORAGE_KEY = 'ayt_mnich_session_token_v1';

export function getStoredSessionToken(): string {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY) || sessionStorage.getItem(SESSION_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredSessionToken(token: string, remember = true) {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    if (token) {
      if (remember) localStorage.setItem(SESSION_STORAGE_KEY, token);
      else sessionStorage.setItem(SESSION_STORAGE_KEY, token);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export const signInWithGoogle = async (remember = true) => {
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
  return signInWithPopup(auth, googleAuthProvider);
};

export const signInWithEmail = async (email: string, password: string, remember = true) => {
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
  return signInWithEmailAndPassword(auth, email, password);
};

export const registerWithEmail = async (
  email: string,
  password: string,
  displayName?: string,
  remember = true,
) => {
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName && displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() });
  }
  await sendEmailVerification(cred.user).catch(() => {});
  return cred;
};

export const resendVerificationEmail = async () => {
  if (!auth.currentUser) throw new Error('No signed-in account.');
  await sendEmailVerification(auth.currentUser);
};

export const requestPasswordReset = async (email: string) => {
  await sendPasswordResetEmail(auth, email.trim());
};

export const logOut = () => {
  setStoredSessionToken('', true);
  return signOut(auth);
};

export async function getIdToken(): Promise<string | null> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

export async function getAuthHeader(): Promise<Record<string, string>> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) return {};
  const token = await user.getIdToken();
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  const sTok = getStoredSessionToken();
  if (sTok) headers['X-AYT-Session'] = sTok;
  return headers;
}

export async function apiFetch<T = unknown>(
  input: string,
  init: RequestInit = {},
  requireToken = false,
): Promise<T> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (requireToken && !user) {
    throw new Error('Please sign in to perform this action.');
  }

  const headers = new Headers(init.headers);
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  const sTok = getStoredSessionToken();
  if (sTok) headers.set('X-AYT-Session', sTok);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(input, { ...init, headers });
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { error: text };
    }
  }

  if (!response.ok) {
    const errMsg =
      payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Request failed (${response.status})`;
    throw new Error(errMsg);
  }

  return payload as T;
}
