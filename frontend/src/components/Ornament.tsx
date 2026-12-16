// Eight-point star divider (Khatam), a staple of Mughal and Islamic geometric ornament.
export default function Ornament({ className = "" }: { className?: string }) {
  const pts: string[] = [];
  for (let i = 0; i < 16; i++) {
    const a = ((-90 + i * 22.5) * Math.PI) / 180;
    const r = i % 2 === 0 ? 11 : 5;
    pts.push(`${(14 + r * Math.cos(a)).toFixed(2)},${(14 + r * Math.sin(a)).toFixed(2)}`);
  }
  return (
    <div className={`flex items-center gap-4 ${className}`} aria-hidden="true">
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-brass-400/70" />
      <svg width="28" height="28" viewBox="0 0 28 28">
        <polygon points={pts.join(" ")} fill="#B98B2E" />
      </svg>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-brass-400/70" />
    </div>
  );
}
