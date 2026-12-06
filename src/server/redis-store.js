import { LEADERBOARD_LIMIT } from './api.js';

export function createRedisStore(redis) {
  const scoreKey = date => `carve:v1:${date}:scores`;
  const nameKey = id => `carve:v1:player:${id}:name`;
  return {
    async read(date, id) {
      const key = scoreKey(date);
      const [entries, best] = await Promise.all([
        redis.zRange(key, 0, LEADERBOARD_LIMIT - 1, { by: 'rank' }),
        id ? redis.zScore(key, id) : undefined,
      ]);
      const names = entries.length ? await redis.mGet(entries.map(entry => nameKey(entry.member))) : [];
      return {
        best: best == null ? null : Math.abs(best),
        records: entries.map(({ member, score }, i) => ({ id: member, name: names[i] ?? 'Reddit player', score: Math.abs(score) })),
      };
    },
    async saveBest(date, { id, name }, score) {
      const key = scoreKey(date);
      for (let retry = 0; retry < 6; retry++) {
        const tx = await redis.watch(key);
        let multi = false;
        let ended = false;
        try {
          const stored = await redis.zScore(key, id);
          const previous = stored == null ? null : Math.abs(stored);
          if (previous !== null && previous >= score) return { previous, best: previous };
          await tx.multi();
          multi = true;
          await tx.set(nameKey(id), name);
          await tx.zAdd(key, { member: id, score: -score });
          const result = await tx.exec();
          ended = true;
          if (result?.length === 2) return { previous, best: score };
        } finally {
          if (!ended) {
            if (multi) await tx.discard();
            else await tx.unwatch();
          }
        }
      }
      throw new Error('The leaderboard was busy.');
    },
  };
}
