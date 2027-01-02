export function formatDateTimeLocalAsJapanese(value: string): string {
  if (!value) return "";
  const [date = "", time = ""] = value.split("T");
  return `${date.replaceAll("-", "/")} ${time}`;
}

export type JapaneseDateTimeParseResult =
  { kind: "cleared" } | { kind: "set"; value: string } | { kind: "invalid" };

export function parseJapaneseDateTime(
  text: string,
): JapaneseDateTimeParseResult {
  const trimmed = text.trim();
  if (!trimmed) return { kind: "cleared" };
  const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2}) (\d{1,2}):(\d{2})$/.exec(
    trimmed,
  );
  if (!match) return { kind: "invalid" };
  const [
    ,
    yearText = "",
    monthText = "",
    dayText = "",
    hourText = "",
    minuteText = "",
  ] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (month < 1 || month > 12 || hour > 23 || minute > 59) {
    return { kind: "invalid" };
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return { kind: "invalid" };
  }
  return {
    kind: "set",
    value: `${yearText}-${monthText.padStart(2, "0")}-${dayText.padStart(2, "0")}T${hourText.padStart(2, "0")}:${minuteText}`,
  };
}
