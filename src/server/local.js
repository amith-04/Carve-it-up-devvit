import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { createApi } from './api.js';
import { createFileStore } from './file-store.js';

const players = { A: { id: 'mock-a', name: 'Player A' }, B: { id: 'mock-b', name: 'Player B' } };
const store = createFileStore(resolve(process.env.CARVE_LOCAL_SCORES ?? '.local/scores.json'));
const app = new Hono();
app.route('/api', createApi({
  mode: 'local',
  store,
  identify: c => getCookie(c, 'carve-player') === 'B' ? players.B : players.A,
}));
app.post('/api/local/player', async c => {
  const body = await c.req.json().catch(() => null);
  if (body?.player !== 'A' && body?.player !== 'B') return c.json({ error: 'Choose Player A or Player B.' }, 400);
  setCookie(c, 'carve-player', body.player, { path: '/', httpOnly: true, sameSite: 'Strict', maxAge: 31_536_000 });
  return c.json({ ok: true });
});
app.get('/', c => c.redirect('/preview.html'));
app.use('*', serveStatic({ root: './dist/client' }));

if (!existsSync('dist/client/preview.html')) throw new Error('Run npm run build before starting the local server.');
serve({ fetch: app.fetch, hostname: '127.0.0.1', port: Number(process.env.PORT ?? 5173) }, info => {
  console.log(`Carve it up! local test: http://127.0.0.1:${info.port}`);
});
