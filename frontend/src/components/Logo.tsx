export default function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#252B6A" />
          <stop offset="100%" stopColor="#111438" />
        </linearGradient>
        <linearGradient id="logo-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FDECC2" />
          <stop offset="45%" stopColor="#FAD889" />
          <stop offset="100%" stopColor="#DFA026" />
        </linearGradient>
        <linearGradient id="logo-beam" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#DFA026" />
          <stop offset="50%" stopColor="#FFF2D6" />
          <stop offset="100%" stopColor="#DFA026" />
        </linearGradient>
      </defs>

      {/* Outer rounded shield badge */}
      <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#logo-bg)" />
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="15"
        fill="none"
        stroke="url(#logo-gold)"
        strokeWidth="1.2"
        strokeOpacity="0.4"
      />

      {/* Scales of Justice & Pillar of Law */}
      <g fill="url(#logo-gold)" stroke="url(#logo-gold)">
        {/* Central pillar / finial */}
        <circle cx="32" cy="15" r="2.8" stroke="none" />
        <rect x="31" y="16" width="2" height="31" rx="1" stroke="none" />

        {/* Balance crossbeam */}
        <path d="M15 22 Q32 18 49 22" fill="none" stroke="url(#logo-beam)" strokeWidth="2.2" strokeLinecap="round" />

        {/* Left pan */}
        <line x1="17" y1="23" x2="11" y2="34" strokeWidth="1" strokeOpacity="0.85" />
        <line x1="17" y1="23" x2="23" y2="34" strokeWidth="1" strokeOpacity="0.85" />
        <path d="M10 34 Q17 40 24 34 Z" strokeWidth="1" strokeLinejoin="round" />

        {/* Right pan */}
        <line x1="47" y1="23" x2="41" y2="34" strokeWidth="1" strokeOpacity="0.85" />
        <line x1="47" y1="23" x2="53" y2="34" strokeWidth="1" strokeOpacity="0.85" />
        <path d="M40 34 Q47 40 54 34 Z" strokeWidth="1" strokeLinejoin="round" />

        {/* Classical tiered base */}
        <rect x="24" y="47" width="16" height="3" rx="1" stroke="none" />
        <rect x="20" y="50" width="24" height="3.5" rx="1.2" stroke="none" />
      </g>
    </svg>
  );
}
