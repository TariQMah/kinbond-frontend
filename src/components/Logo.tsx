/** The Kinbond mark: an arch between two shores, with the coupon at its crown. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="130 120 764 764" aria-hidden="true">
      <path d="M266 820 V600 A246 246 0 0 1 758 600 V820" fill="none" stroke="currentColor" strokeWidth="96" />
      <rect x="142" y="820" width="740" height="52" fill="currentColor" />
      <circle cx="512" cy="206" r="70" fill="#E2A93B" />
    </svg>
  );
}
