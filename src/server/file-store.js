import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { LEADERBOARD_LIMIT } from './api.js';

export function createFileStore(filename) {
  let queued = Promise.resolve();
  async function readAll() {
    try {
      return JSON.parse(await readFile(filename, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw error;
    }
  }
  return {
    async read(date, id) {
      await queued;
      const day = (await readAll())[date] ?? {};
      const records = Object.values(day).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
      return { records: records.slice(0, LEADERBOARD_LIMIT), best: day[id]?.score ?? null };
    },
    saveBest(date, { id, name }, score) {
      const write = queued.then(async () => {
        const data = await readAll();
        const day = data[date] ??= {};
        const previous = day[id]?.score ?? null;
        if (previous !== null && previous >= score) return { previous, best: previous };
        day[id] = { id, name, score };
        await mkdir(dirname(filename), { recursive: true });
        await writeFile(filename + '.tmp', JSON.stringify(data));
        await rename(filename + '.tmp', filename);
        return { previous, best: score };
      });
      queued = write.catch(() => {});
      return write;
    },
  };
}
