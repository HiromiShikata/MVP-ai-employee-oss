const ink = "var(--design-text)";
const blue = "var(--design-primary)";
const white = "var(--design-surface)";

function Arm({ path, shirt }: { path: string; shirt: string }) {
  return (
    <>
      <path
        d={path}
        fill="none"
        stroke={ink}
        strokeWidth="16"
        strokeLinecap="round"
      />
      <path
        d={path}
        fill="none"
        stroke={shirt}
        strokeWidth="12"
        strokeLinecap="round"
      />
    </>
  );
}

function Glasses() {
  return (
    <g fill="none" stroke={ink} strokeWidth="2">
      <circle cx="40" cy="39" r="8" />
      <circle cx="60" cy="39" r="8" />
      <path d="M48 39 L52 39" />
    </g>
  );
}

function Headset() {
  return (
    <g stroke={ink}>
      <path d="M22 42 Q22 12 50 12 Q78 12 78 42" fill="none" strokeWidth="3" />
      <rect
        x="18"
        y="38"
        width="7"
        height="12"
        rx="2"
        fill={blue}
        strokeWidth="1.5"
      />
      <rect
        x="75"
        y="38"
        width="7"
        height="12"
        rx="2"
        fill={blue}
        strokeWidth="1.5"
      />
      <path d="M78 48 Q80 60 66 62" fill="none" strokeWidth="2" />
    </g>
  );
}

export function EmployeeFigure({
  occupationName,
  name,
  photoUrl,
  className = "size-28",
}: {
  occupationName: string;
  name: string;
  photoUrl?: string | null;
  className?: string;
}) {
  const frameClassName = `aspect-square shrink-0 rounded-[var(--radius)] bg-figure-background ${className}`;
  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={name}
        className={`object-cover ${frameClassName}`}
      />
    );
  }
  const isEngineer = occupationName.includes("エンジニア");
  const shirt = isEngineer ? ink : blue;
  return (
    <svg
      role="img"
      aria-label={name}
      viewBox="-6 0 112 112"
      className={frameClassName}
    >
      <Arm path="M24 84 Q14 108 16 132" shirt={shirt} />
      <Arm path="M76 84 Q86 108 84 132" shirt={shirt} />
      <path
        d="M18 160 L18 104 Q18 76 36 70 L44 67 L56 67 L64 70 Q82 76 82 104 L82 160 Z"
        fill={shirt}
        stroke={ink}
        strokeWidth="2"
      />
      <path
        d="M42 67 L50 80 L58 67"
        fill={white}
        stroke={ink}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect
        x="44"
        y="58"
        width="12"
        height="12"
        fill={white}
        stroke={ink}
        strokeWidth="2"
      />
      <circle
        cx="50"
        cy="38"
        r="26"
        fill={white}
        stroke={ink}
        strokeWidth="2"
      />
      <path
        d="M24 38 Q20 8 50 8 Q80 8 76 38 Q70 22 50 22 Q32 22 24 38 Z"
        fill={ink}
      />
      <rect x="40" y="36" width="5" height="8" rx="2.5" fill={ink} />
      <rect x="55" y="36" width="5" height="8" rx="2.5" fill={ink} />
      <path
        d="M43 52 Q50 58 57 52"
        fill="none"
        stroke={ink}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {isEngineer ? <Glasses /> : <Headset />}
    </svg>
  );
}
