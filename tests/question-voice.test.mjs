import test from 'node:test';
import assert from 'node:assert/strict';
import { synthesize } from '../functions/speech.mjs';

const question = {
  question: 'Who built the ark?',
  options: ['Daniel', 'Noah', 'David', 'Paul'],
  correctIndex: 1,
  explanation: 'Noah built it.',
};

test('sends just the question and ordered choices and returns WAV bytes', async () => {
  const wav = Buffer.alloc(48);
  wav.write('RIFF');
  wav.write('WAVE', 8);
  const result = await synthesize(question, 'test-key', async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(
      body.input[0].content[0].text,
      'Who built the ark?\n\nA. Daniel\n\nB. Noah\n\nC. David\n\nD. Paul',
    );
    assert.equal(init.headers['x-goog-api-key'], 'test-key');
    return Response.json({
      steps: [
        {
          type: 'model_output',
          content: [{ type: 'audio', data: wav.toString('base64') }],
        },
      ],
    });
  });
  assert.deepEqual(result, wav);
});

test('rejects a failed request or a response with no recording', async () => {
  await assert.rejects(
    synthesize(question, '', () => new Response(null, { status: 429 })),
    /429/,
  );
  await assert.rejects(
    synthesize(question, '', () => Response.json({ steps: [] })),
    /no playable/,
  );
});
