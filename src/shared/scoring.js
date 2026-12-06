export const N = 480;
export const MASK_BYTES = N * N / 8;
export const MASK_BASE64_LENGTH = MASK_BYTES / 3 * 4;

export function packMask(rgba) {
  const mask = new Uint8Array(MASK_BYTES);
  for (let i = 0; i < N * N; i++) {
    if (rgba[i * 4 + 3] >= 128) mask[i >> 3] |= 1 << (i & 7);
  }
  return mask;
}

export function maskFromSpans(spans) {
  const mask = new Uint8Array(MASK_BYTES);
  for (let span = 0; span < spans.length; span += 2) {
    for (let i = spans[span]; i < spans[span + 1]; i++) mask[i >> 3] |= 1 << (i & 7);
  }
  return mask;
}

const bitCounts = Uint8Array.from({ length: 256 }, (_, byte) => {
  let count = 0;
  for (; byte; byte &= byte - 1) count++;
  return count;
});

export function accuracy(target, player) {
  if (target.length !== MASK_BYTES || player.length !== MASK_BYTES) throw new RangeError('Invalid mask length');
  let intersection = 0;
  let union = 0;
  for (let i = 0; i < MASK_BYTES; i++) {
    intersection += bitCounts[target[i] & player[i]];
    union += bitCounts[target[i] | player[i]];
  }
  return union === 0 ? null : 100 * intersection / union;
}

export const scoreText = value => value === null ? '—' : value.toFixed(1) + '%';
