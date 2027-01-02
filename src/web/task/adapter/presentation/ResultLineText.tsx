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

export function isTableSeparatorLine(text: string): boolean {
  const cells = resultLineCellsOf(text);
  return cells !== null && isTableSeparatorRow(cells);
}

export function resultLineIsTableHeaderOf(
  texts: readonly string[],
  index: number,
): boolean {
  const cells = resultLineCellsOf(texts[index] ?? "");
  return cells !== null && isTableSeparatorLine(texts[index + 1] ?? "");
}

export function resultTableColumnCountOf(texts: readonly string[]): number {
  return texts.reduce((count, text) => {
    const cells = resultLineCellsOf(text);
    if (cells === null || isTableSeparatorRow(cells)) return count;
    return Math.max(count, cells.length);
  }, 0);
}

export function resultTableTemplateOf(columnCount: number): string {
  return `repeat(${columnCount}, minmax(6rem, 1fr))`;
}

function keyedCellsOf(cells: string[]): { key: string; text: string }[] {
  const keyed: { key: string; text: string }[] = [];
  for (const cell of cells) {
    const previous = keyed.at(-1)?.key ?? "";
    keyed.push({ key: `${previous}|${cell}`, text: cell });
  }
  return keyed;
}

export function ResultLineText({
  text,
  columnCount,
  header = false,
}: {
  text: string;
  columnCount?: number;
  header?: boolean;
}) {
  const cells = resultLineCellsOf(text);
  if (cells !== null) {
    if (isTableSeparatorRow(cells)) return null;
    return (
      <span className="block min-w-0 py-1 pr-2 text-sm">
        <span
          className={`grid gap-x-3 ${header ? "font-bold" : ""}`}
          style={{
            gridTemplateColumns: resultTableTemplateOf(
              columnCount ?? cells.length,
            ),
          }}
        >
          {keyedCellsOf(cells).map((cell) => (
            <span key={cell.key} className="wrap-anywhere">
              {cell.text}
            </span>
          ))}
        </span>
      </span>
    );
  }
  const heading = /^#{1,6}\s+(.*)$/.exec(text);
  if (heading) {
    return (
      <span className="py-1 pr-2 text-base font-bold wrap-anywhere">
        {heading[1]}
      </span>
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
