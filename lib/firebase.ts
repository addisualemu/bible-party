import {
  initializeApp,
  getApp,
  getApps,
  type FirebaseOptions,
} from 'firebase/app';
import {
  getAuth,
  setPersistence,
  browserSessionPersistence,
  signInAnonymously,
  connectAuthEmulator,
} from 'firebase/auth';
import { getDatabase, connectDatabaseEmulator } from 'firebase/database';

function readFirebaseConfig(): FirebaseOptions {
  const raw = process.env.NEXT_PUBLIC_FIREBASE_CONFIG;
  if (!raw) {
    throw new Error(
      'Missing NEXT_PUBLIC_FIREBASE_CONFIG. Copy .env.example to .env.',
    );
  }
  return JSON.parse(raw) as FirebaseOptions;
}

// Firebase web configuration identifies the app; security is enforced by Auth and database.rules.json.
export const firebaseConfig = readFirebaseConfig();
let ready: Promise<string> | undefined;
export function services() {
  const name = 'bible-party';
  const exists = getApps().some((app) => app.name === name);
  const app = exists ? getApp(name) : initializeApp(firebaseConfig, name);
  const auth = getAuth(app);
  const db = getDatabase(app);
  if (
    !exists &&
    typeof location !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(location.hostname) &&
    new URLSearchParams(location.search).get('emulator') === '1'
  ) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', {
      disableWarnings: true,
    });
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
  }
  return { auth, db };
}
export function identity() {
  if (!ready)
    ready = (async () => {
      const { auth } = services();
      await setPersistence(auth, browserSessionPersistence);
      await auth.authStateReady();
      return auth.currentUser?.uid ?? (await signInAnonymously(auth)).user.uid;
    })().catch((error) => {
      ready = undefined;
      throw error;
    });
  return ready;
}
export function friendlyError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  if (
    code.includes('operation-not-allowed') ||
    code.includes('admin-restricted-operation') ||
    code.includes('configuration-not-found')
  )
    return 'Anonymous sign-in needs to be enabled for this Firebase project. Open Firebase Console → Authentication → Sign-in method → Anonymous, then try again.';
  if (
    code.includes('permission') ||
    String(error).includes('PERMISSION_DENIED')
  )
    return 'Firebase denied this action. Make sure the Bible Party database rules are installed, the room is still open, and your answer is on time.';
  if (code.includes('network'))
    return 'We couldn’t reach the game. Check your connection and try again.';
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.';
}
