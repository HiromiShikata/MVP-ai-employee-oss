const TABLE_SEPARATOR_CELL = /^:?-{3,}:?$/;

export function resultLineCellsOf(text: string): string[] | null {
  const trimmed = text.trim();
  if (
    trimmed.length < 2 ||
    !trimmed.startsWith("|") ||
    !trimmed.endsWith("|")
  ) {
    return null;
  }
  return trimmed
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

export function isTableSeparatorRow(cells: string[]): boolean {
  return cells.every((cell) => TABLE_SEPARATOR_CELL.test(cell));
}

function keyedCellsOf(cells: string[]): { key: string; text: string }[] {
  const keyed: { key: string; text: string }[] = [];
  for (const cell of cells) {
    const previous = keyed.at(-1)?.key ?? "";
    keyed.push({ key: `${previous}|${cell}`, text: cell });
  }
  return keyed;
}

export function ResultLineText({ text }: { text: string }) {
  const cells = resultLineCellsOf(text);
  if (cells !== null) {
    if (isTableSeparatorRow(cells)) return null;
    return (
      <span
        className="grid min-w-0 gap-x-3 py-1 pr-2 text-sm"
        style={{
          gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))`,
        }}
      >
        {keyedCellsOf(cells).map((cell) => (
          <span key={cell.key} className="min-w-0 wrap-anywhere">
            {cell.text}
          </span>
        ))}
      </span>
    );
  }
  const heading = /^#{1,6}\s+(.*)$/.exec(text);
  if (heading) {
    return (
      <span className="py-1 pr-2 font-bold wrap-anywhere">{heading[1]}</span>
    );
  }
  const item = /^-\s+(.*)$/.exec(text);
  if (item) {
    return <span className="py-1 pr-2 wrap-anywhere">・{item[1]}</span>;
  }
  return (
    <span className="whitespace-pre-wrap py-1 pr-2 wrap-anywhere">
      {text || " "}
    </span>
  );
}
