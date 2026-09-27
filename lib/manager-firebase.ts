import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  initializeAuth,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  get,
  getDatabase,
  ref,
  runTransaction,
  serverTimestamp,
  update,
} from 'firebase/database';
import { firebaseConfig } from './firebase';
import {
  MAX_QUESTIONS,
  categoryNameErrors,
  normalizeCategoryName,
  validateQuestion,
  type CatalogQuestion,
  type CategoryRecord,
  type QuestionCatalog,
} from './question-catalog';

export const CATALOG_PATH = 'bibleParty/questionBank';
export const CATEGORIES_PATH = 'bibleParty/categories';
export const MANAGER_EMAIL = 'manager@example.com';
export const MANAGER_PASSWORD = 'bibleparty';
export function managerServices() {
  const name = 'bible-party-manager';
  const exists = getApps().some((app) => app.name === name);
  const app = exists ? getApp(name) : initializeApp(firebaseConfig, name);
  const auth = exists
    ? getAuth(app)
    : initializeAuth(app, { persistence: browserLocalPersistence });
  const db = getDatabase(app);
  return { auth, db };
}
export async function signInManager(password: string) {
  if (password !== MANAGER_PASSWORD)
    throw new Error('That password is not correct.');
  const { auth } = managerServices();
  try {
    await signInWithEmailAndPassword(auth, MANAGER_EMAIL, MANAGER_PASSWORD);
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';
    if (
      code !== 'auth/user-not-found' &&
      code !== 'auth/invalid-credential' &&
      code !== 'auth/invalid-login-credentials'
    )
      throw error;
    try {
      await createUserWithEmailAndPassword(
        auth,
        MANAGER_EMAIL,
        MANAGER_PASSWORD,
      );
    } catch (createError) {
      const createCode = (createError as { code?: string }).code ?? '';
      if (createCode === 'auth/email-already-in-use') throw error;
      throw createError;
    }
  }
}
export const signOutManager = () => signOut(managerServices().auth);
export async function verifyManager() {
  const { db } = managerServices();
  await get(ref(db, 'bibleParty/managerAccess'));
}
export async function ensureCategories(names: Iterable<string>) {
  const { auth, db } = managerServices();
  if (!auth.currentUser) throw new Error('Sign in before saving questions.');
  const unique = [
    ...new Set(
      [...names]
        .map(normalizeCategoryName)
        .filter((name) => name && !categoryNameErrors(name).length),
    ),
  ];
  if (!unique.length) return [];
  const snapshot = await get(ref(db, CATEGORIES_PATH));
  const existing = (snapshot.val() ?? {}) as Record<string, CategoryRecord>;
  const created: string[] = [];
  const updates: Record<string, { createdAt: ReturnType<typeof serverTimestamp> }> =
    {};
  for (const name of unique) {
    if (existing[name]) continue;
    updates[name] = { createdAt: serverTimestamp() };
    created.push(name);
  }
  if (created.length) await update(ref(db, CATEGORIES_PATH), updates);
  return created;
}
export async function saveCatalog(
  changes: Record<string, CatalogQuestion | null>,
  expectedRevision: number,
) {
  const { auth, db } = managerServices();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in before saving questions.');
  const categories: string[] = [];
  Object.values(changes).forEach((question) => {
    if (question) {
      const checked = validateQuestion(question);
      if (checked.errors.length) throw new Error(checked.errors.join(' '));
      if (checked.question) categories.push(checked.question.category);
    }
  });
  await ensureCategories(categories);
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
