import { serve } from '@hono/node-server';
import { context, createServer, getServerPort, redis } from '@devvit/web/server';
import { Hono } from 'hono';
import { createApi } from './api.js';
import { createRedisStore } from './redis-store.js';

const app = new Hono();
app.route('/api', createApi({
  mode: 'reddit',
  store: createRedisStore(redis),
  identify: () => context.userId ? { id: context.userId, name: context.username ?? 'Reddit player' } : null,
}));

serve({ fetch: app.fetch, createServer, port: getServerPort() });
