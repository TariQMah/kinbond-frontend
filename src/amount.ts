// Stellar amounts are 7-decimal fixed point. They never pass through a float
// on the way to the chain.

export function toStroops(amount: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount.trim());
  if (!m) throw new Error(`not an amount: ${amount}`);
  return BigInt(m[1]!) * 10_000_000n + BigInt((m[2] ?? '').padEnd(7, '0'));
}

export function fromStroops(v: bigint): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const s = `${a / 10_000_000n}.${(a % 10_000_000n).toString().padStart(7, '0')}`;
  return neg ? `-${s}` : s;
}

/** For display only: thousands separators, trailing zeros trimmed to `min` decimals. */
export function show(v: bigint | string, min = 2): string {
  const s = typeof v === 'bigint' ? fromStroops(v) : v;
  const [int, frac = ''] = s.split('.');
  const trimmed = frac.replace(/0+$/, '').padEnd(min, '0');
  const grouped = (int ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return trimmed ? `${grouped}.${trimmed}` : grouped;
}

export function isAmount(s: string): boolean {
  return /^(\d+)(?:\.(\d{1,7}))?$/.test(s.trim()) && toStroops(s) > 0n;
}
