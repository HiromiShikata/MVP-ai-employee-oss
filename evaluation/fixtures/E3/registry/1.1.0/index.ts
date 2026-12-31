export const YEN_FORMAT_VERSION = "1.1.0";

export function formatYen(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  const digits = Math.abs(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}${digits}円`;
}
