import { exitExpandedMode, requestExpandedMode } from '@devvit/web/client';

async function request(path, body) {
  const response = await fetch('/api/' + path, {
    signal: AbortSignal.timeout(8000),
    ...(body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Request failed.');
  return result;
}

export const loadState = () => request('state');
export const changeMockPlayer = player => request('local/player', { player });
export const saveScore = (date, mask) => request('scores', { date, mask: btoa(String.fromCharCode(...mask)) });
export const openExpanded = (event, entry) => requestExpandedMode(event, entry, { title: 'Carve it up!' });
export const closeExpanded = event => exitExpandedMode(event);
