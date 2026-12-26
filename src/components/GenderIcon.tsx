interface GenderIconProps {
  gender: 'male' | 'female';
  className?: string;
  strokeWidth?: number;
}

/**
 * Crisp inline SVG Male (♂) / Female (♀) symbol.
 * Renders identically across iOS Safari, Android Chrome, Samsung Internet & Desktop
 * (unlike Unicode ♂/♀ glyphs whose arrow/circle offsets shift between fonts).
 */
export function GenderIcon({ gender, className = 'h-3 w-3', strokeWidth = 2.4 }: GenderIconProps) {
  if (gender === 'female') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <circle cx="12" cy="8.5" r="5" />
        <line x1="12" y1="13.5" x2="12" y2="21" />
        <line x1="8.5" y1="17.5" x2="15.5" y2="17.5" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <circle cx="9.5" cy="14.5" r="5" />
      <line x1="13.1" y1="10.9" x2="20" y2="4" />
      <polyline points="14.5 4 20 4 20 9.5" />
    </svg>
  );
}
