import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(
  new URL('../lib/question-catalog.ts', import.meta.url),
  'utf8',
);
const { validateQuestion, previewImport, toGameQuestion, IMPORT_EXAMPLE } =
  await import(
    'data:text/javascript;base64,' +
      Buffer.from(
        ts.transpileModule(source, {
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
          },
        }).outputText,
      ).toString('base64')
  );
const q = JSON.parse(IMPORT_EXAMPLE)[0];
const preview = (data, bank = {}, mode = 'skip') =>
  previewImport(JSON.stringify(data), bank, mode);
test('normalizes valid questions and removes manager metadata from game decks', () => {
  const { enabled: _enabled, ...base } = q;
  const result = validateQuestion({
    ...base,
    question: `  ${base.question}  `,
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.question.enabled, true);
  assert.deepEqual(toGameQuestion(result.question), base);
  assert.notEqual(toGameQuestion(q).options, q.options);
});
test('validates every required field, option cardinality, bounds and safe IDs', () => {
  for (const patch of [
    { id: 'bad/id' },
    { id: '__proto__' },
    { id: 'constructor' },
    { category: 'All Scripture' },
    { category: 'x'.repeat(41) },
    { category: 'Bad/Name' },
    { difficulty: 'legendary' },
    { question: ' ' },
    { question: 'x'.repeat(301) },
    { reference: '' },
    { explanation: '' },
    { options: ['A', 'a', 'B', 'C'] },
    { options: ['A', 'B', 'C'] },
    { options: ['A', 'B', 'C', 'D', 'E'] },
    { options: [1, 'B', 'C', 'D'] },
    { correctIndex: 4 },
    { correctIndex: '0' },
    { correctIndex: 0.5 },
    { enabled: 'true' },
    { unexpected: 123 },
  ]) {
    assert.ok(
      validateQuestion({ ...q, ...patch }).errors.length,
      JSON.stringify(patch),
    );
  }
  for (const id of ['toString', 'valueOf', 'hasOwnProperty'])
    assert.equal(preview([{ ...q, id }]).adds, 1);
});
test('tracks new collections during import preview', () => {
  const preview = previewImport(
    JSON.stringify([
      {
        ...q,
        id: 'kings-1',
        category: 'Kings of Israel',
        question: 'Who was the first king of Israel?',
      },
    ]),
    {},
    'skip',
    ['Old Testament'],
  );
  assert.deepEqual(preview.newCategories, ['Kings of Israel']);
  assert.equal(preview.adds, 1);
});
test('handles JSON forms, invalid syntax, empty batches, size and row limits', () => {
  assert.equal(preview({ questions: [q] }).adds, 1);
  assert.equal(previewImport('\uFEFF' + IMPORT_EXAMPLE, {}, 'skip').adds, 1);
  for (const text of ['{', '[]', '{}', 'null', ' '.repeat(2097153)])
    assert.ok(previewImport(text, {}, 'skip').errors.length);
  assert.ok(preview(Array(501).fill(q)).errors.length);
});
test('previews add, skip and explicit updates without mutating existing bank', () => {
  const bank = { [q.id]: q };
  const changed = { ...q, question: 'A revised question?' };
  assert.equal(preview([changed], bank).skips, 1);
  assert.equal(preview([changed], bank, 'update').updates, 1);
  assert.equal(bank[q.id].question, q.question);
  assert.equal(
    preview([{ ...q, id: 'second', question: 'A second question?' }], bank)
      .adds,
    1,
  );
});
test('rejects repeated IDs, normalized duplicate questions, and invalid batches atomically', () => {
  assert.ok(preview([q, q]).errors.length);
  assert.ok(
    preview([
      q,
      { ...q, id: 'second', question: ` ${q.question.toUpperCase()} ` },
    ]).errors.length,
  );
  const result = preview([q, { ...q, id: 'bad', correctIndex: 9 }]);
  assert.equal(result.rows[1].row, 2);
  assert.ok(result.rows[1].errors.length);
  assert.ok(result.errors.length);
});
test('validates final collection so simultaneous text swaps work and capacity is enforced', () => {
  const second = { ...q, id: 'second', question: 'Second question?' };
  const result = preview(
    [
      { ...q, question: second.question },
      { ...second, question: q.question },
    ],
    { [q.id]: q, second },
    'update',
  );
  assert.deepEqual(result.errors, []);
  const full = Object.fromEntries(
    Array.from({ length: 1000 }, (_, i) => [
      `q${i}`,
      { ...q, id: `q${i}`, question: `Question ${i}?` },
    ]),
  );
  assert.ok(preview([q], full).errors.length);
});
