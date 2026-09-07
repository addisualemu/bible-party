import { get, ref } from 'firebase/database';
import { identity, services } from './firebase';
import { toGameQuestion, type QuestionCatalog } from './question-catalog';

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
