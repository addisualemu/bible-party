import { get, ref } from 'firebase/database';
import { identity, services } from './firebase';
import {
  DEFAULT_CATEGORIES,
  listCategories,
  toGameQuestion,
  type CategoryRecord,
  type QuestionCatalog,
} from './question-catalog';

export async function loadQuestionBank() {
  await identity();
  const snapshot = await get(ref(services().db, 'bibleParty/questionBank'));
  if (!snapshot.exists()) {
    const { QUESTIONS } = await import('./questions');
    return QUESTIONS;
  }
  const catalog = snapshot.val() as QuestionCatalog;
  return Object.values(catalog.questions ?? {})
    .filter((q) => q.enabled)
    .map(toGameQuestion);
}

export async function loadCategories() {
  await identity();
  const snapshot = await get(ref(services().db, 'bibleParty/categories'));
  if (!snapshot.exists()) return [...DEFAULT_CATEGORIES];
  const records = (snapshot.val() ?? {}) as Record<string, CategoryRecord>;
  const names = listCategories(Object.keys(records));
  return names.length ? names : [...DEFAULT_CATEGORIES];
}
