import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      { experimentalAutoDetectLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

export const FIREBASE_META = {
  projectId: firebaseConfig.projectId,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
  storageBucket: firebaseConfig.storageBucket,
} as const;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  code?: string | null;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function extractFirebaseCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    code: extractFirebaseCode(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatErrorForUser(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const directCode = extractFirebaseCode(error);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      return humanizeFirebaseError(
        parsed.error,
        parsed.path ?? undefined,
        parsed.code ?? undefined,
        parsed.operationType ?? undefined
      );
    }
  } catch {
    // Not JSON, continue with raw message
  }
  return humanizeFirebaseError(raw, undefined, directCode ?? undefined);
}

function humanizeFirebaseError(
  message: string,
  path?: string,
  code?: string,
  operationType?: string
): string {
  const lower = message.toLowerCase();
  const codeSuffix = code ? ` [${code}]` : '';
  const targetLabel = path ? ` (${operationType ? `${operationType} ` : ''}${path})` : '';

  if (lower.includes('the client is offline') || lower.includes('network-request-failed')) {
    return `Unable to reach Firebase${codeSuffix}: ${message}`;
  }
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied') || lower.includes('permission_denied')) {
    return `Firestore permission error${targetLabel}${codeSuffix}: ${message}. Make sure the latest firestore.rules are published on database ${FIREBASE_META.firestoreDatabaseId} (and not overwritten by the Customer/Rider app).`;
  }
  if (lower.includes('quota exceeded')) {
    return `Firestore daily quota exceeded${codeSuffix}: ${message}`;
  }
  if (lower.includes('storage/unauthorized')) {
    return `Storage upload permission denied${codeSuffix}: ${message}`;
  }
  if (lower.includes('auth/invalid-credential') || lower.includes('auth/wrong-password') || lower.includes('auth/user-not-found')) {
    return `Invalid email or password${codeSuffix}: ${message}`;
  }
  if (lower.includes('auth/email-already-in-use')) {
    return `An account with this email already exists${codeSuffix}: ${message}`;
  }
  if (lower.includes('auth/weak-password')) {
    return `Password should be at least 6 characters long${codeSuffix}: ${message}`;
  }
  if (lower.includes('auth/operation-not-allowed')) {
    return `Email/Password sign-in is not enabled in Firebase Authentication Console${codeSuffix}: ${message}`;
  }
  if (lower.includes('auth/popup-closed-by-user')) {
    return `Google sign-in popup was closed before finishing${codeSuffix}: ${message}`;
  }
  if (lower.includes('auth/popup-blocked')) {
    return `Sign-in popup was blocked by your browser${codeSuffix}: ${message}`;
  }
  return `${code ? `${code}: ` : ''}${message || 'An unexpected error occurred.'}`;
}

let inFlightConnectionTest: Promise<{ ok: boolean; error?: string }> | null = null;

async function probeServerOnce(): Promise<{ ok: boolean; offlineError?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    const code = extractFirebaseCode(error) || '';
    const msg = error instanceof Error ? error.message : String(error);
    const lower = msg.toLowerCase();
    if (
      code === 'unavailable' ||
      lower.includes('the client is offline') ||
      lower.includes('could not reach cloud firestore') ||
      lower.includes('network')
    ) {
      return { ok: false, offlineError: msg };
    }
    // Permission denied from server confirms live Firestore connectivity
    return { ok: true };
  }
}

async function runConnectionCheck(): Promise<{ ok: boolean; error?: string }> {
  if (
    !firebaseConfig.projectId ||
    !firebaseConfig.apiKey ||
    !firebaseConfig.firestoreDatabaseId
  ) {
    console.error('Please check your Firebase configuration.');
    return {
      ok: false,
      error: 'Firebase configuration is incomplete (missing projectId, apiKey, or firestoreDatabaseId).',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: 'Your device is currently offline. Reconnect to the internet and tap Retry.',
    };
  }

  const first = await probeServerOnce();
  if (first.ok) return { ok: true };

  // Re-enable network and retry once in case initial transport handshake stalled
  try {
    await enableNetwork(db);
  } catch {
    // Ignore enableNetwork errors and proceed with retry probe
  }
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const second = await probeServerOnce();
  if (second.ok) return { ok: true };

  if (
    (second.offlineError || first.offlineError || '').toLowerCase().includes('the client is offline')
  ) {
    console.error('Please check your Firebase configuration.');
  }
  return {
    ok: false,
    error: `Firestore backend unreachable (${second.offlineError || first.offlineError || 'timeout'}). Check your connection and tap Retry.`,
  };
}

export function testConnection(): Promise<{ ok: boolean; error?: string }> {
  if (!inFlightConnectionTest) {
    inFlightConnectionTest = runConnectionCheck().finally(() => {
      inFlightConnectionTest = null;
    });
  }
  return inFlightConnectionTest;
}
