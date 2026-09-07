import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  getAuth,
  initializeAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  connectDatabaseEmulator,
  get,
  getDatabase,
  ref,
  runTransaction,
  serverTimestamp,
} from 'firebase/database';
import { firebaseConfig } from './firebase';
import {
  MAX_QUESTIONS,
  validateQuestion,
  type CatalogQuestion,
  type QuestionCatalog,
} from './question-catalog';

export const CATALOG_PATH = 'bibleParty/questionBank';
export function managerServices() {
  const name = 'bible-party-manager';
  const exists = getApps().some((app) => app.name === name);
  const app = exists ? getApp(name) : initializeApp(firebaseConfig, name);
  const auth = exists
    ? getAuth(app)
    : initializeAuth(app, {
        persistence: browserLocalPersistence,
        popupRedirectResolver: browserPopupRedirectResolver,
      });
  const db = getDatabase(app);
  if (
    !exists &&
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
export async function signInManager() {
  const { auth } = managerServices();

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, provider);
}
export const signOutManager = () => signOut(managerServices().auth);
export async function verifyManager() {
  const { db } = managerServices();
  await get(ref(db, 'bibleParty/managerAccess'));
}
export async function saveCatalog(
  changes: Record<string, CatalogQuestion | null>,
  expectedRevision: number,
) {
  const { auth, db } = managerServices();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in before saving questions.');
  Object.values(changes).forEach((question) => {
    if (question) {
      const checked = validateQuestion(question);
      if (checked.errors.length) throw new Error(checked.errors.join(' '));
    }
  });
  let conflict = false;
  const result = await runTransaction(
    ref(db, CATALOG_PATH),
    (current: QuestionCatalog | null) => {
      // Transactions may first receive an empty local cache. Retry on server data.
      if (!current) return current;
      if (current.revision !== expectedRevision) {
        conflict = true;
        return;
      }
      const questions = { ...current.questions };
      Object.entries(changes).forEach(([id, q]) => {
        if (q) questions[id] = q;
        else delete questions[id];
      });
      if (Object.keys(questions).length > MAX_QUESTIONS)
        throw new Error(`The bank can hold up to ${MAX_QUESTIONS} questions.`);
      return {
        revision: current.revision + 1,
        questions,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      };
    },
    { applyLocally: false },
  );
  if (!result.committed || conflict)
    throw new Error(
      'Another editor changed the bank. Your work is still here; reload the latest version and try again.',
    );
  if (!result.snapshot.exists())
    throw new Error('The shared question bank is not initialized yet.');
}
