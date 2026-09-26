import type { Question } from './types';

export const CATEGORIES = [
  'Old Testament',
  'New Testament',
  'Life of Jesus',
  'Miracles',
  'Parables',
  'Prophets',
  'Women of the Bible',
] as const;
export const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'] as const;
export const MAX_QUESTIONS = 1000;
export const MAX_IMPORT = 500;
export const MAX_JSON_BYTES = 2 * 1024 * 1024;
export type CatalogQuestion = Question & { enabled: boolean };
export type QuestionCatalog = {
  revision: number;
  updatedAt: number;
  updatedBy: string;
  questions?: Record<string, CatalogQuestion>;
};
export type ImportRow = {
  row: number;
  question?: CatalogQuestion;
  errors: string[];
  action: 'add' | 'update' | 'skip' | 'error';
};
export type ImportPreview = {
  rows: ImportRow[];
  errors: string[];
  adds: number;
  updates: number;
  skips: number;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const limits = { id: 40, question: 300, reference: 100, explanation: 600 };
export const normalizeQuestionText = (text: string) =>
  text.trim().replace(/\s+/g, ' ').toLowerCase();

export function validateQuestion(value: unknown): {
  question?: CatalogQuestion;
  errors: string[];
} {
  const errors: string[] = [];
  if (!isObject(value)) return { errors: ['Each question must be an object.'] };
  const allowed = [
    'id',
    'category',
    'difficulty',
    'question',
    'options',
    'correctIndex',
    'reference',
    'explanation',
    'enabled',
  ];
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length) errors.push(`Unknown fields: ${unknown.join(', ')}.`);
  const cleaned: Record<string, unknown> = { ...value };
  for (const [key, limit] of Object.entries(limits)) {
    if (typeof value[key] !== 'string' || !value[key].trim())
      errors.push(`${key} is required.`);
    else {
      cleaned[key] = value[key].trim();
      if ((cleaned[key] as string).length > limit)
        errors.push(`${key} must be ${limit} characters or fewer.`);
    }
  }
  if (
    typeof cleaned.id === 'string' &&
    !/^[A-Za-z0-9_-]{1,40}$/.test(cleaned.id)
  )
    errors.push(
      'id may contain only letters, numbers, underscores, and hyphens.',
    );
  if (['__proto__', 'constructor', 'prototype'].includes(String(cleaned.id)))
    errors.push('Choose a different id; this id is reserved.');
  if (!(CATEGORIES as readonly unknown[]).includes(value.category))
    errors.push(
      `category must be ${CATEGORIES.slice(0, -1).join(', ')}, or ${CATEGORIES[CATEGORIES.length - 1]}.`,
    );
  if (!(DIFFICULTIES as readonly unknown[]).includes(value.difficulty))
    errors.push(
      `difficulty must be ${DIFFICULTIES.slice(0, -1).join(', ')}, or ${DIFFICULTIES[DIFFICULTIES.length - 1]}.`,
    );
  if (!Array.isArray(value.options) || value.options.length !== 4)
    errors.push('options must contain exactly four answers.');
  else {
    const options = value.options.map((option) =>
      typeof option === 'string' ? option.trim() : '',
    );
    if (options.some((option) => !option || option.length > 150))
      errors.push('Each answer must contain 1–150 characters.');
    if (new Set(options.map(normalizeQuestionText)).size !== 4)
      errors.push('The four answers must be distinct.');
    cleaned.options = options;
  }
  if (
    !Number.isInteger(value.correctIndex) ||
    Number(value.correctIndex) < 0 ||
    Number(value.correctIndex) > 3
  )
    errors.push('correctIndex must be 0, 1, 2, or 3 (A, B, C, or D).');
  if (value.enabled !== undefined && typeof value.enabled !== 'boolean')
    errors.push('enabled must be true or false.');
  cleaned.enabled = value.enabled ?? true;
  return errors.length
    ? { errors }
    : { question: cleaned as CatalogQuestion, errors };
}

export function previewImport(
  text: string,
  existing: Record<string, CatalogQuestion>,
  mode: 'skip' | 'update',
): ImportPreview {
  const result: ImportPreview = {
    rows: [],
    errors: [],
    adds: 0,
    updates: 0,
    skips: 0,
  };
  if (new TextEncoder().encode(text).length > MAX_JSON_BYTES)
    return {
      ...result,
      errors: ['This JSON is larger than 2 MB. Split it into smaller batches.'],
    };
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return {
      ...result,
      errors: [
        'Invalid JSON. Check commas, quotes, and brackets, then preview again.',
      ],
    };
  }
  const records = Array.isArray(data)
    ? data
    : isObject(data) && Array.isArray(data.questions)
      ? data.questions
      : null;
  if (!records)
    return {
      ...result,
      errors: [
        'Use an array of questions, or an object with a questions array.',
      ],
    };
  if (!records.length || records.length > MAX_IMPORT)
    return {
      ...result,
      errors: [`Import between 1 and ${MAX_IMPORT} questions at a time.`],
    };
  const seen = new Set<string>();
  for (const [index, value] of records.entries()) {
    const { question, errors } = validateQuestion(value);
    if (question && seen.has(question.id))
      errors.push('This id appears more than once in this batch.');
    if (question) seen.add(question.id);
    const action =
      errors.length || !question
        ? 'error'
        : Object.hasOwn(existing, question.id)
          ? mode === 'update'
            ? 'update'
            : 'skip'
          : 'add';
    result.rows.push({ row: index + 1, question, errors, action });
  }
  // Check the final catalog so updates can safely resolve existing duplicates.
  const next = { ...existing };
  result.rows.forEach((row) => {
    if (row.question && (row.action === 'add' || row.action === 'update'))
      next[row.question.id] = row.question;
  });
  const textIds = new Map<string, string[]>();
  Object.values(next).forEach((q) => {
    const text = normalizeQuestionText(q.question);
    textIds.set(text, [...(textIds.get(text) ?? []), q.id]);
  });
  result.rows.forEach((row) => {
    if (row.question && (row.action === 'add' || row.action === 'update')) {
      const duplicates =
        textIds.get(normalizeQuestionText(row.question.question)) ?? [];
      if (duplicates.length > 1) {
        row.errors.push(
          `Duplicate question text (IDs: ${duplicates.join(', ')}).`,
        );
        row.action = 'error';
      }
    }
    if (row.action === 'add') result.adds++;
    if (row.action === 'update') result.updates++;
    if (row.action === 'skip') result.skips++;
  });
  if (Object.keys(next).length > MAX_QUESTIONS)
    result.errors.push(
      `The question bank can hold up to ${MAX_QUESTIONS} questions.`,
    );
  if (result.rows.some((row) => row.errors.length))
    result.errors.push(
      'Fix the highlighted rows before importing. Nothing has been saved.',
    );
  return result;
}

export function toGameQuestion(q: CatalogQuestion): Question {
  return {
    id: q.id,
    category: q.category,
    difficulty: q.difficulty,
    question: q.question,
    options: [...q.options],
    correctIndex: q.correctIndex,
    reference: q.reference,
    explanation: q.explanation,
  };
}

export const IMPORT_EXAMPLE = JSON.stringify(
  [
    {
      id: 'custom-001',
      category: 'Old Testament',
      difficulty: 'easy',
      question: 'Who led the Israelites across the Jordan River?',
      options: ['Joshua', 'Solomon', 'Samuel', 'Elijah'],
      correctIndex: 0,
      reference: 'Joshua 3:7–17',
      explanation:
        'Joshua led the people as they crossed the Jordan into the promised land.',
      enabled: true,
    },
  ],
  null,
  2,
);
