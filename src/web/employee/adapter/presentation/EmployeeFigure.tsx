import type { OccupationFigure } from "../../domain/occupationFigure";

const INK = "var(--design-text)";
const BLUE = "var(--design-primary)";
const WHITE = "var(--design-surface)";

const HAIR = {
  engineer: "M24 38 Q20 8 50 8 Q80 8 76 38 Q70 22 50 22 Q32 22 24 38 Z",
  support:
    "M22 44 Q16 6 50 6 Q84 6 78 44 L80 58 Q74 46 70 40 Q50 24 30 40 Q26 46 20 58 Z",
};

function FigureBody({
  figure,
  seated,
}: {
  figure: OccupationFigure;
  seated: boolean;
}) {
  const shirt = figure === "engineer" ? INK : BLUE;
  const arms = seated
    ? ["M24 84 Q16 112 33 140", "M76 84 Q84 112 67 140"]
    : ["M24 84 Q14 108 16 132", "M76 84 Q86 108 84 132"];
  return (
    <g>
      {arms.map((arm) => (
        <g key={arm} fill="none" strokeLinecap="round">
          <path d={arm} stroke={INK} strokeWidth="16" />
          <path d={arm} stroke={shirt} strokeWidth="12" />
        </g>
      ))}
      <path
        d="M18 160 L18 104 Q18 76 36 70 L44 67 L56 67 L64 70 Q82 76 82 104 L82 160 Z"
        fill={shirt}
        stroke={INK}
        strokeWidth="2"
      />
      <path
        d="M42 67 L50 80 L58 67"
        fill={WHITE}
        stroke={INK}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="44" y="58" width="12" height="12" fill={WHITE} stroke={INK} />
      <circle
        cx="50"
        cy="38"
        r="26"
        fill={WHITE}
        stroke={INK}
        strokeWidth="2"
      />
      <path d={HAIR[figure]} fill={INK} />
      <rect x="40" y="36" width="5" height="8" rx="2.5" fill={INK} />
      <rect x="55" y="36" width="5" height="8" rx="2.5" fill={INK} />
      <path
        d="M43 52 Q50 58 57 52"
        fill="none"
        stroke={INK}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {figure === "engineer" ? (
        <g fill="none" stroke={INK} strokeWidth="2">
          <circle cx="40" cy="39" r="8" />
          <circle cx="60" cy="39" r="8" />
          <path d="M48 39 L52 39" />
        </g>
      ) : (
        <g stroke={INK}>
          <path
            d="M22 42 Q22 12 50 12 Q78 12 78 42"
            fill="none"
            strokeWidth="3"
          />
          <rect x="18" y="38" width="7" height="12" rx="2" fill={BLUE} />
          <rect x="75" y="38" width="7" height="12" rx="2" fill={BLUE} />
          <path d="M78 48 Q80 60 66 62" fill="none" strokeWidth="2" />
        </g>
      )}
      {seated
        ? ["33", "67"].map((x) => (
            <ellipse
              key={x}
              cx={x}
              cy="142"
              rx="7"
              ry="5"
              fill={WHITE}
              stroke={INK}
              strokeWidth="2"
            />
          ))
        : null}
    </g>
  );
}

export function EmployeePortrait({
  name,
  figure,
  photoUrl,
  className = "h-40 w-28",
}: {
  name: string;
  figure: OccupationFigure;
  photoUrl: string | null;
  className?: string;
}) {
  return (
    <div
      className={`flex shrink-0 items-end justify-center overflow-hidden rounded-lg bg-background ${className}`}
    >
      {photoUrl ? (
        <img src={photoUrl} alt={name} className="size-full object-cover" />
      ) : (
        <svg
          viewBox="0 0 100 160"
          role="img"
          aria-label={name}
          className="h-full max-h-40 w-full"
          preserveAspectRatio="xMidYMax meet"
        >
          <FigureBody figure={figure} seated={false} />
        </svg>
      )}
    </div>
  );
}

export function EmployeeDeskFigure({ figure }: { figure: OccupationFigure }) {
  return (
    <svg viewBox="0 120 200 260" aria-hidden="true" className="h-28 w-20">
      <rect x="56" y="180" width="88" height="76" rx="4" fill={INK} />
      <rect x="62" y="186" width="76" height="62" fill={BLUE} opacity=".35" />
      <g transform="translate(50,130)">
        <FigureBody figure={figure} seated />
      </g>
      <rect x="10" y="290" width="180" height="12" rx="3" fill={BLUE} />
      <rect x="20" y="302" width="10" height="68" fill={INK} />
      <rect x="170" y="302" width="10" height="68" fill={INK} />
    </svg>
  );
}
