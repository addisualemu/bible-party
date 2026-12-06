export async function synthesize({ question, options }, key, request = fetch) {
  const choices = options.map(
    (option, i) => String.fromCharCode(65 + i) + '. ' + option,
  );
  const script = [question, ...choices].join('\n\n');
  const response = await request(
    'https://generativelanguage.googleapis.com/v1beta/interactions',
    {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(85000),
      body: JSON.stringify({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'user_input',
            content: [
              {
                type: 'text',
                text: script,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style:
                      'Read as a warm Bible quiz host. Pause after the question and between choices. Speak each letter and choice clearly, with equal emphasis.',
                  },
                ],
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice: 'Kore' }] },
      }),
    },
  );
  if (!response.ok)
    throw new Error(
      'Gemini speech request failed with status ' + response.status,
    );
  const body = await response.json();
  const audio = body.steps
    ?.filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content ?? [])
    .findLast((part) => part.type === 'audio');
  const wav = Buffer.from(audio?.data ?? '', 'base64');
  if (
    wav.length <= 44 ||
    wav.toString('ascii', 0, 4) !== 'RIFF' ||
    wav.toString('ascii', 8, 12) !== 'WAVE'
  )
    throw new Error('Gemini returned no playable WAV audio.');
  return wav;
}
