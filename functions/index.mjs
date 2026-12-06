import { createHash, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { getDownloadURL, getStorage } from 'firebase-admin/storage';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { synthesize } from './speech.mjs';

initializeApp();
const apiKey = defineSecret('GEMINI_API_KEY');

export const generateQuestionVoice = onCall(
  {
    secrets: [apiKey],
    timeoutSeconds: 120,
    maxInstances: 1,
    concurrency: 1,
  },
  async ({ auth, data }) => {
    if (
      auth?.token.email !== 'manager@example.com' ||
      auth.token.firebase?.sign_in_provider !== 'password'
    ) {
      throw new HttpsError(
        'permission-denied',
        'Sign in as the question manager.',
      );
    }
    const id = data?.id;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(id)) {
      throw new HttpsError('invalid-argument', 'Invalid question ID.');
    }
    const root = getDatabase().ref('bibleParty');
    const question = (
      await root.child('questionBank/questions/' + id).get()
    ).val();
    if (!question?.enabled) return { skipped: true };

    const source = JSON.stringify([question.question, ...question.options]);
    const hash = createHash('sha256').update(source).digest('hex');
    // Keep the same draw on retries so a saved recording always matches its choices.
    const options = [...question.options];
    const draw = Buffer.from(hash, 'hex');
    for (let i = options.length - 1; i > 0; i--) {
      const j = draw[i] % (i + 1);
      [options[i], options[j]] = [options[j], options[i]];
    }
    const file = getStorage()
      .bucket()
      .file('bible-party/voices/' + hash + '.wav');
    const [exists] = await file.exists();
    if (!exists) {
      const wav = await synthesize(
        { question: question.question, options },
        apiKey.value(),
      );
      await file.save(wav, {
        resumable: false,
        metadata: {
          contentType: 'audio/wav',
          cacheControl: 'public,max-age=31536000,immutable',
          metadata: { firebaseStorageDownloadTokens: randomUUID() },
        },
      });
    }
    await root
      .child('questionVoices/' + id)
      .set({ source, options, url: await getDownloadURL(file) });
    return { skipped: false };
  },
);
