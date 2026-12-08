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

const { tvMusicBed, TV_MUSIC, clampMusicVolume, loadMusicVolume, saveMusicVolume } =
  await loadTs('../lib/show-audio.ts');

const memoryStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
  };
};

test('the big screen keeps the question bed through the reveal', () => {
  assert.equal(tvMusicBed('reading'), TV_MUSIC.question);
  assert.equal(tvMusicBed('question'), TV_MUSIC.question);
  assert.equal(tvMusicBed('closing'), TV_MUSIC.question);
  assert.equal(tvMusicBed('reveal'), TV_MUSIC.question);
});

test('the big screen uses the menu bed outside a round', () => {
  for (const phase of ['lobby', 'finished', 'closed', undefined])
    assert.equal(tvMusicBed(phase), TV_MUSIC.menu);
});

test('background music level stays between silent and full', () => {
  assert.equal(clampMusicVolume(undefined), 1);
  assert.equal(clampMusicVolume('nope'), 1);
  assert.equal(clampMusicVolume(-0.2), 0);
  assert.equal(clampMusicVolume(1.4), 1);
  assert.equal(clampMusicVolume(0.456), 0.46);
});

test('background music level is saved in the browser', () => {
  globalThis.localStorage = memoryStorage();
  assert.equal(loadMusicVolume(), 1);
  assert.equal(saveMusicVolume(0.4), 0.4);
  assert.equal(loadMusicVolume(), 0.4);
  assert.equal(saveMusicVolume(0), 0);
  assert.equal(loadMusicVolume(), 0);
  localStorage.setItem('bible-party-music-volume', 'loud');
  assert.equal(loadMusicVolume(), 1);
});
