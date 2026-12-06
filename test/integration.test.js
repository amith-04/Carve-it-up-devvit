import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApi } from '../src/server/api.js';
import { createFileStore } from '../src/server/file-store.js';
import { createRedisStore } from '../src/server/redis-store.js';
import { challengeFor, LEVELS, targetFor } from '../src/shared/daily.js';
import { accuracy, MASK_BYTES, N, packMask } from '../src/shared/scoring.js';

test('the three shapes and erasers rotate on the UTC boundary', () => {
  const date = stamp => challengeFor(new Date(stamp));
  assert.deepEqual(date('2026-12-06T05:29:59+05:30'), { date: '2026-12-05', levelIndex: 0 });
  assert.deepEqual(date('2026-12-06T05:30:00+05:30'), { date: '2026-12-06', levelIndex: 1 });
  assert.equal(date('2026-12-07T12:00:00Z').levelIndex, 2);
  assert.equal(date('2026-12-08T12:00:00Z').levelIndex, 0);
  assert.equal(date('2026-12-04T12:00:00Z').levelIndex, 2);
  assert.deepEqual(LEVELS.map(level => level.eraser.shape), ['circle', 'rect', 'tri']);
});

test('IoU counts missing and excess ink and retains the alpha threshold', () => {
  const rgba = new Uint8Array(N * N * 4);
  rgba[3] = 128;
  rgba[7] = 127;
  rgba[11] = 255;
  const player = packMask(rgba);
  const target = new Uint8Array(MASK_BYTES);
  assert.equal(player[0], 0b00000101);
  assert.equal(accuracy(target, target), null);
  target[0] = 0b00000011;
  assert.equal(accuracy(target, player), 100 / 3);
  for (let i = 0; i < LEVELS.length; i++) {
    assert.equal(accuracy(targetFor(i), targetFor(i)), 100);
    assert.equal(accuracy(targetFor(i), new Uint8Array(MASK_BYTES)), 0);
  }
});

test('API validates masks, auth and UTC day, then saves daily bests and sorts ranks', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'carve-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'scores.json');
  const users = { a: { id: 'mock-a', name: 'Player A' }, b: { id: 'mock-b', name: 'Player B' } };
  let now = new Date('2026-12-05T23:59:59Z');
  const create = () => createApi({ mode: 'local', store: createFileStore(path), now: () => now,
    identify: c => users[c.req.header('Test-Player')] ?? null });
  const app = create();
  const date = '2026-12-05';
  const solid = Buffer.alloc(MASK_BYTES, 255).toString('base64');
  const empty = Buffer.alloc(MASK_BYTES).toString('base64');
  const submit = (name, payload, api = app) => api.request('/scores', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Test-Player': name }, body: JSON.stringify(payload),
  });
  assert.equal((await submit('', { date, mask: solid })).status, 401);
  assert.equal((await submit('a', { date, score: 100, mask: solid })).status, 400);
  assert.equal((await submit('a', { date, mask: 'bad' })).status, 400);
  assert.equal((await submit('a', { date, mask: 'A'.repeat(50_000) })).status, 413);
  assert.equal((await submit('a', { date: '2026-12-04', mask: solid })).status, 409);
  const first = await (await submit('b', { date, mask: solid })).json();
  assert.equal(first.score.toFixed(1), '20.4');
  assert.deepEqual(await (await submit('b', { date, mask: empty })).json(), {
    score: 0, previous: first.score, best: first.score,
  });
  await submit('a', { date, mask: Buffer.from(targetFor(0)).toString('base64') });
  const board = await (await create().request('/state', { headers: { 'Test-Player': 'b' } })).json();
  assert.deepEqual(board.entries.map(({ name, rank, current }) => [name, rank, current]), [
    ['Player A', 1, false], ['Player B', 2, true],
  ]);
  assert.equal(board.best, first.score);
  now = new Date('2026-12-06T00:00:00Z');
  assert.equal((await submit('a', { date, mask: solid })).status, 409);
  assert.deepEqual((await (await app.request('/state')).json()).entries, []);
});

test('simultaneous local writes keep the highest score and preserve displayed ties', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'carve-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'scores.json');
  const store = createFileStore(path);
  const date = '2026-12-05';
  const a = { id: 'a', name: 'Player A' };
  await Promise.all([store.saveBest(date, a, 70.01), store.saveBest(date, a, 70.04), store.saveBest(date, a, 15),
    store.saveBest(date, { id: 'b', name: 'Player B' }, 70.01)]);
  const api = createApi({ mode: 'local', store, identify: () => a, now: () => new Date(date) });
  const state = await (await api.request('/state')).json();
  assert.equal(state.best, 70.04);
  assert.deepEqual(state.entries.map(entry => entry.rank), [1, 1]);
});

test('Redis adapter retries a conflict and releases a watch when the best is already higher', async () => {
  let scored = -60;
  let name;
  let watches = 0;
  let released = 0;
  const redis = {
    zScore: async () => scored,
    zRange: async () => [{ member: 'reddit-a', score: scored }],
    mGet: async () => [name],
    watch: async () => {
      watches++;
      let nextScore;
      let nextName;
      return {
        async multi() {},
        async set(_key, value) { nextName = value; },
        async zAdd(_key, { score }) { nextScore = score; },
        async exec() {
          if (watches === 1) {
            scored = -65;
            return [];
          }
          scored = nextScore;
          name = nextName;
          return ['OK', 0];
        },
        async unwatch() { released++; },
      };
    },
  };
  const store = createRedisStore(redis);
  const player = { id: 'reddit-a', name: 'Player A' };
  const date = '2026-12-05';
  assert.deepEqual(await store.saveBest(date, player, 70), { previous: 65, best: 70 });
  assert.deepEqual(await store.saveBest(date, player, 69), { previous: 70, best: 70 });
  assert.deepEqual(await store.read(date, player.id), { best: 70, records: [{ ...player, score: 70 }] });
  assert.equal(watches, 3);
  assert.equal(released, 1);
});
