/** "1.2.10" < "1.10.0"; missing parts count as 0; non-numeric parts as 0. */
export function versionInferieure(installee: string | null, minimale: string): boolean {
  if (!installee) return false;
  const a = installee.split('.').map((x) => parseInt(x, 10) || 0);
  const b = minimale.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d < 0;
  }
  return false;
}
