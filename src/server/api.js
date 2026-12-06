import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { challengeFor, targetFor } from '../shared/daily.js';
import { accuracy, MASK_BASE64_LENGTH, scoreText } from '../shared/scoring.js';

export const LEADERBOARD_LIMIT = 50;

export async function getScores(store, date, player) {
  const { records, best } = await store.read(date, player?.id);
  let rank = 0;
  let previous = '';
  const entries = records.map(({ id, name, score }, index) => {
    const display = scoreText(score);
    if (display !== previous) rank = index + 1;
    previous = display;
    return { name, score, rank, current: id === player?.id };
  });
  return { best, entries, rank: entries.find(entry => entry.current)?.rank ?? null };
}

export function createApi({ identify, store, mode, now = () => new Date() }) {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.get('/state', async c => {
    const day = challengeFor(now());
    const player = await identify(c);
    return c.json({ mode, day, player: player?.name ?? null, ...await getScores(store, day.date, player) });
  });
  app.post('/scores', bodyLimit({ maxSize: 40 * 1024, onError: c => c.json({ error: 'Board payload too large.' }, 413) }), async c => {
    const player = await identify(c);
    if (!player) return c.json({ error: 'A signed-in Reddit player is needed to save a score.' }, 401);
    if (!c.req.header('Content-Type')?.startsWith('application/json')) {
      return c.json({ error: 'Expected a JSON payload.' }, 415);
    }
    const body = await c.req.json().catch(() => null);
    const day = challengeFor(now());
    if (!body || typeof body.date !== 'string' || typeof body.mask !== 'string' ||
        Object.keys(body).some(key => key !== 'date' && key !== 'mask') ||
        body.mask.length !== MASK_BASE64_LENGTH || /[^A-Za-z0-9+/]/.test(body.mask)) {
      return c.json({ error: 'Invalid board submission.' }, 400);
    }
    if (body.date !== day.date) return c.json({ error: 'A new UTC challenge has started. Return to the post to play it.' }, 409);
    const score = accuracy(targetFor(day.levelIndex), Buffer.from(body.mask, 'base64'));
    if (score === null) return c.json({ error: 'The board could not be scored.' }, 400);
    const { previous, best } = await store.saveBest(day.date, player, score);
    return c.json({ score, previous, best });
  });
  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: 'Scores are temporarily unavailable. Please try again.' }, 503);
  });
  return app;
}
