/** 4-digit PIN (SPEC §8.1). Rejects trivial codes. */
export function pinValide(pin: string): boolean {
  if (!/^\d{4}$/.test(pin)) return false;
  if (/^(\d)\1{3}$/.test(pin)) return false; // 0000, 1111…
  return !['0123', '1234', '2345', '3456', '4567', '5678', '6789', '9876', '8765', '7654', '6543', '5432', '4321', '3210'].includes(pin);
}

/** After 5 wrong PINs, wait 30 s, then double each time (max 15 min). */
export function attenteApresEchecsMs(echecs: number): number {
  if (echecs < 5) return 0;
  return Math.min(30_000 * 2 ** (echecs - 5), 15 * 60_000);
}
