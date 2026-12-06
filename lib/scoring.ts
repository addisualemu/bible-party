import type { Answer, Player, Question, RoundResult, Settings } from './types';

export function selectDeck(
  bank: Question[],
  settings: Settings,
  random = Math.random,
): Question[] {
  const pool = bank.filter(
    (q) =>
      (settings.category === 'All Scripture' ||
        q.category === settings.category) &&
      (settings.difficulty === 'mixed' || q.difficulty === settings.difficulty),
  );
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, settings.rounds).map((q) => {
    if (q.voiceUrl) return q;
    const choices = q.options.map((text, index) => ({ text, index }));
    for (let i = choices.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [choices[i], choices[j]] = [choices[j], choices[i]];
    }
    return {
      ...q,
      options: choices.map((c) => c.text),
      correctIndex: choices.findIndex((c) => c.index === q.correctIndex),
    };
  });
}

export function scoreRound(
  question: Question,
  players: Record<string, Player>,
  answers: Record<string, Answer>,
  startedAt: number,
  durationMs: number,
  previous?: RoundResult,
): RoundResult {
  const points: RoundResult['points'] = {};
  for (const uid of Object.keys(players)) {
    const answer = answers[uid];
    const untimed = durationMs <= 0;
    const correct =
      !!answer &&
      answer.choice === question.correctIndex &&
      answer.submittedAt >= startedAt &&
      (untimed || answer.submittedAt < startedAt + durationMs);
    const streak = correct ? (previous?.points[uid]?.streak ?? 0) + 1 : 0;
    const speedBonus =
      correct && !untimed
        ? Math.round(
            500 *
              Math.max(
                0,
                Math.min(1, 1 - (answer.submittedAt - startedAt) / durationMs),
              ),
          )
        : 0;
    const streakBonus = correct
      ? Math.min(Math.max(0, streak - 1) * 100, 500)
      : 0;
    points[uid] = {
      points: correct ? 500 + speedBonus + streakBonus : 0,
      correct,
      streak,
      speedBonus,
      streakBonus,
    };
  }
  return {
    correctIndex: question.correctIndex,
    reference: question.reference,
    explanation: question.explanation,
    points,
  };
}

export function leaderboard(
  players: Record<string, Player>,
  results: Record<string, RoundResult>,
) {
  const rows = Object.entries(players).map(([uid, player]) => ({
    uid,
    ...player,
    score: Object.values(results).reduce(
      (sum, r) => sum + (r.points?.[uid]?.points ?? 0),
      0,
    ),
    correct: Object.values(results).filter((r) => r.points?.[uid]?.correct)
      .length,
  }));
  rows.sort(
    (a, b) =>
      b.score - a.score ||
      a.joinedAt - b.joinedAt ||
      a.uid.localeCompare(b.uid),
  );
  return rows.map((row, index) => ({
    ...row,
    rank: rows.findIndex((r) => r.score === row.score) + 1,
    position: index + 1,
  }));
}
