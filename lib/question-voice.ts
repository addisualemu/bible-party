export type QuestionVoice = { source: string; url: string; options: string[] };

export function voiceSource(question: { question: string; options: string[] }) {
  return JSON.stringify([question.question, ...question.options]);
}
