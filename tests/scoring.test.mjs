import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const loadTs = async (path) =>
  import(
    'data:text/javascript;base64,' +
      Buffer.from(
        ts.transpileModule(
          await readFile(new URL(path, import.meta.url), 'utf8'),
          {
            compilerOptions: {
              module: ts.ModuleKind.ESNext,
              target: ts.ScriptTarget.ES2022,
            },
          },
        ).outputText,
      ).toString('base64')
  );
const { scoreRound, selectDeck, leaderboard } =
  await loadTs('../lib/scoring.ts');
const { QUESTIONS } = await loadTs('../lib/questions.ts');
const players = {
  a: { name: 'Anna', avatar: 0, joinedAt: 1 },
  b: { name: 'Ben', avatar: 1, joinedAt: 2 },
  c: { name: 'Chris', avatar: 2, joinedAt: 3 },
};
test('question bank is complete, unique, balanced, and has four distinct choices', () => {
  assert.equal(QUESTIONS.length, 112);
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, 112);
  for (const q of QUESTIONS) {
    assert.equal(new Set(q.options).size, 4);
    assert.ok(q.correctIndex >= 0 && q.correctIndex <= 3);
    assert.ok(q.reference && q.explanation);
  }
  for (const category of [
    'Old Testament',
    'New Testament',
    'Life of Jesus',
    'Miracles',
    'Parables',
    'Prophets',
    'Women of the Bible',
  ])
    for (const difficulty of ['easy', 'medium', 'hard', 'expert'])
      assert.equal(
        QUESTIONS.filter(
          (q) => q.category === category && q.difficulty === difficulty,
        ).length,
        4,
      );
});
test('deck filters and caps to available unique questions while preserving correct answers', () => {
  const deck = selectDeck(
    QUESTIONS,
    { category: 'Old Testament', difficulty: 'hard', rounds: 20, seconds: 20 },
    () => 0.25,
  );
  assert.equal(deck.length, 4);
  assert.equal(new Set(deck.map((q) => q.id)).size, 4);
  for (const q of deck) {
    const source = QUESTIONS.find((s) => s.id === q.id);
    assert.equal(
      q.options[q.correctIndex],
      source.options[source.correctIndex],
    );
  }
});
test('a narrated round preserves the spoken choices and correct answer', () => {
  const q = { ...QUESTIONS[0], voiceUrl: 'https://example.test/question.wav' };
  const [round] = selectDeck([q], { category: 'All Scripture', difficulty: 'mixed', rounds: 1 }, () => 0);
  assert.deepEqual(round.options, q.options);
  assert.equal(round.correctIndex, q.correctIndex);
  assert.equal(round.voiceUrl, q.voiceUrl);
});
test('speed bonus uses authoritative time; early, late, wrong and absent answers earn zero', () => {
  const q = QUESTIONS[0];
  const start = 100000;
  const result = scoreRound(
    q,
    players,
    {
      a: { choice: q.correctIndex, submittedAt: start + 5000 },
      b: { choice: q.correctIndex, submittedAt: start + 20000 },
    },
    start,
    20000,
  );
  assert.equal(result.points.a.points, 875);
  assert.equal(result.points.b.points, 0);
  assert.equal(result.points.c.points, 0);
  assert.equal(
    scoreRound(
      q,
      players,
      { a: { choice: q.correctIndex, submittedAt: start - 1 } },
      start,
      20000,
    ).points.a.points,
    0,
  );
  assert.equal(
    scoreRound(
      q,
      players,
      { a: { choice: (q.correctIndex + 1) % 4, submittedAt: start } },
      start,
      20000,
    ).points.a.points,
    0,
  );
});
test('untimed rounds keep late correct answers and skip the speed bonus', () => {
  const q = QUESTIONS[0];
  const start = 100000;
  const result = scoreRound(
    q,
    players,
    {
      a: { choice: q.correctIndex, submittedAt: start + 120000 },
      b: { choice: q.correctIndex, submittedAt: start - 1 },
    },
    start,
    0,
  );
  assert.equal(result.points.a.correct, true);
  assert.equal(result.points.a.speedBonus, 0);
  assert.equal(result.points.a.points, 500);
  assert.equal(result.points.b.points, 0);
  assert.equal(result.points.c.points, 0);
});
test('streak bonuses cap at 500 and misses reset the streak', () => {
  const q = QUESTIONS[0];
  let previous;
  for (let i = 0; i < 9; i++)
    previous = scoreRound(
      q,
      players,
      { a: { choice: q.correctIndex, submittedAt: 100000 } },
      100000,
      20000,
      previous,
    );
  assert.equal(previous.points.a.streak, 9);
  assert.equal(previous.points.a.points, 1500);
  const miss = scoreRound(q, players, {}, 100000, 20000, previous);
  assert.equal(miss.points.a.streak, 0);
  const again = scoreRound(
    q,
    players,
    { a: { choice: q.correctIndex, submittedAt: 100000 } },
    100000,
    20000,
    miss,
  );
  assert.equal(again.points.a.points, 1000);
});
test('recomputing a round is idempotent; tied totals share a rank', () => {
  const q = QUESTIONS[0];
  const answers = {
    a: { choice: q.correctIndex, submittedAt: 100000 },
    b: { choice: q.correctIndex, submittedAt: 100000 },
  };
  const one = scoreRound(q, players, answers, 100000, 20000);
  assert.deepEqual(one, scoreRound(q, players, answers, 100000, 20000));
  const board = leaderboard(players, { q0: one });
  assert.deepEqual(
    board.map((r) => r.rank),
    [1, 1, 3],
  );
  assert.equal(board[0].score, 1000);
});
