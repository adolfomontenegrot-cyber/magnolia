const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

export function CatIcon({ cat }: { cat: string }) {
  switch (cat) {
    case "labios":
      return <svg viewBox="0 0 64 40" {...common}><path d="M3 20C12 9 20 5 26 9c3 2 4 2 6 0 2 2 3 2 6 0 6-4 14 0 23 11" /><path d="M3 20c10 2 20 2 29 1 9 1 19 1 29-1" /><path d="M3 20c9 11 19 16 29 16s20-5 29-16" /></svg>;
    case "nariz":
      return <svg viewBox="0 0 48 64" {...common}><path d="M18 4c0 14 4 26 14 38 4 5 2 10-4 10h-6" /><path d="M22 52c-3 0-6 2-6 5" /><path d="M30 46c-4 0-6 3-6 6" /></svg>;
    case "toxina":
      return <svg viewBox="0 0 64 64" {...common}><path d="M44 8l12 12" /><path d="M50 14l-8 8" /><rect x="18" y="20" width="14" height="32" rx="2" transform="rotate(45 25 36)" /><path d="M14 50l-8 8" /><path d="M30 26l4 4M25 31l4 4M20 36l4 4" /></svg>;
    case "dental":
      return <svg viewBox="0 0 64 64" {...common}><path d="M20 8c-8 0-12 6-12 14 0 9 4 12 6 20 2 9 3 16 8 16 4 0 4-12 10-12s6 12 10 12c5 0 6-7 8-16 2-8 6-11 6-20 0-8-4-14-12-14-6 0-8 3-12 3s-6-3-12-3z" /></svg>;
    case "cosmetologia":
      return <svg viewBox="0 0 64 64" {...common}><path d="M32 10c7 8 12 15 12 22a12 12 0 1 1-24 0c0-7 5-14 12-22z" /><path d="M32 22v22M24 34c4 0 8-3 8-7M40 38c-4 0-8-3-8-7" /></svg>;
    case "pabellon":
      return <svg viewBox="0 0 64 64" {...common}><rect x="10" y="14" width="44" height="36" rx="4" /><path d="M32 22v20M22 32h20" /></svg>;
    case "evaluacion":
      return <svg viewBox="0 0 64 64" {...common}><rect x="14" y="10" width="36" height="46" rx="3" /><path d="M24 10V6h16v4" /><path d="M22 26h20M22 34h20M22 42h12" /></svg>;
    default:
      return <svg viewBox="0 0 64 64" {...common}><path d="M32 6c9 12 16 21 16 31a16 16 0 0 1-32 0c0-10 7-19 16-31z" /><path d="M26 40a7 7 0 0 0 6 6" /></svg>;
  }
}
