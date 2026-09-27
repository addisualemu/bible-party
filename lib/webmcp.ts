import { createRoom, joinRoom } from './game';
import { AVATARS, DEFAULT_SETTINGS } from './types';
type WebTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: object;
  annotations: { readOnlyHint: boolean; untrustedContentHint: boolean };
  execute: (input: unknown) => Promise<object>;
};
type Context = {
  registerTool: (
    tool: WebTool,
    options: { signal: AbortSignal },
  ) => void | Promise<void>;
};
function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Expected an object.');
  return input as Record<string, unknown>;
}
export function registerGameTools() {
  const context = (document as Document & { modelContext?: Context })
    .modelContext;
  if (!context?.registerTool) return;
  const lifecycle = new AbortController();
  const tools: WebTool[] = [
    {
      name: 'create_bible_party_room',
      title: 'Create a Bible Party room',
      description:
        'Create a live room with ten mixed Bible questions and twenty seconds per question, then open the host screen.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      async execute(input) {
        if (Object.keys(object(input)).length)
          throw new Error('No fields are accepted.');
        const room = await createRoom(DEFAULT_SETTINGS);
        location.hash = `host/${room.code}`;
        return { roomCode: room.code, role: 'host' };
      },
    },
    {
      name: 'join_bible_party_room',
      title: 'Join a Bible Party room',
      description:
        'Join an open room as a player using the six-digit room code and a nickname, then open the player screen.',
      inputSchema: {
        type: 'object',
        properties: {
          code: { type: 'string', pattern: '^[0-9]{6}$' },
          nickname: { type: 'string', minLength: 2, maxLength: 18 },
          avatar: { type: 'integer', minimum: 0, maximum: AVATARS.length - 1 },
        },
        required: ['code', 'nickname'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: true },
      async execute(input) {
        const value = object(input);
        if (
          Object.keys(value).some(
            (key) => !['code', 'nickname', 'avatar'].includes(key),
          ) ||
          typeof value.code !== 'string' ||
          typeof value.nickname !== 'string' ||
          (value.avatar !== undefined && typeof value.avatar !== 'number')
        )
          throw new Error(
            'Provide a code, nickname, and optional avatar number.',
          );
        const room = await joinRoom(
          value.code,
          value.nickname,
          Number(value.avatar ?? 0),
        );
        location.hash = `play/${room.code}`;
        return { roomCode: room.code, role: 'player' };
      },
    },
  ];
  for (const tool of tools)
    try {
      void Promise.resolve(
        context.registerTool(tool, { signal: lifecycle.signal }),
      ).catch(() => {});
    } catch {
      /* Optional browser capability. */
    }
  return () => lifecycle.abort();
}
