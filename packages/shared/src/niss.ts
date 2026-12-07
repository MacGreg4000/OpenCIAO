/**
 * Belgian national number (NISS / INSZ) and BIS number validation.
 * Format: YYMMDD-SSS-CC, 11 digits; CC = 97 - (first 9 digits mod 97),
 * with "2" prefixed to the 9 digits for people born from 2000.
 * BIS numbers add 20 (gender unknown) or 40 (gender known) to the month.
 */
export function normaliserNiss(input: string): string {
  return input.replace(/\D/g, '');
}

export function nissValide(input: string): boolean {
  const n = normaliserNiss(input);
  if (!/^\d{11}$/.test(n)) return false;
  const base = n.slice(0, 9);
  const check = Number(n.slice(9));
  const cs = (b: bigint) => 97 - Number(b % 97n);
  if (cs(BigInt(base)) === check) return true;
  return cs(BigInt('2' + base)) === check;
}

export function estNumeroBis(input: string): boolean {
  const n = normaliserNiss(input);
  const month = Number(n.slice(2, 4));
  return month >= 20 && month <= 52;
}

/** "85073012345" -> "85.07.30-***.**" */
export function masquerNiss(input: string): string {
  const n = normaliserNiss(input);
  if (n.length !== 11) return '***********';
  return `${n.slice(0, 2)}.${n.slice(2, 4)}.${n.slice(4, 6)}-***.**`;
}
