/** Display formatting helpers (GAME_DESIGN.md §11: meters up to 999 m, then km with 1 decimal). */
export function formatDistance(meters: number): string {
  const m = Math.max(0, Math.floor(meters));
  if (m < 1000) return `${m} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

export function formatScore(score: number): string {
  return Math.max(0, Math.floor(score)).toLocaleString('en-US');
}

export function formatCombo(combo: number): string {
  return `x${combo.toFixed(2)}`;
}

export function formatPercent(ratio: number): string {
  return `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`;
}
