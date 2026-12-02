import { SITE } from "@/config/site";

/** The Streams mark: two waves flowing side by side, teal and orange. Drawn on a 64 grid. */
export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={glow ? { filter: "drop-shadow(0 0 10px rgba(94,234,212,0.45))" } : undefined}
    >
      <path d={WAVE_A} stroke="#5EEAD4" strokeWidth={4.5} strokeLinecap="round" />
      <path d={WAVE_B} stroke="#FFA66B" strokeWidth={4.5} strokeLinecap="round" />
    </svg>
  );
}

export const WAVE_A = "M8 25c6-7 12-7 18 0s12 7 18 0 8-5 12-3";
export const WAVE_B = "M8 41c6-7 12-7 18 0s12 7 18 0 8-5 12-3";

/** The brand name as a logo: "Stream" in teal + "s". */
export function Wordmark({ className = "" }: { className?: string }) {
  const name = SITE.brand.name;
  return (
    <span className={`font-semibold tracking-tight ${className}`}>
      <span className="text-gold">{name.slice(0, -1)}</span>
      {name.slice(-1)}
    </span>
  );
}
