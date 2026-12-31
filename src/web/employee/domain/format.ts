export function formatClock(instant: string): string {
  return new Date(instant).toLocaleTimeString("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(instant: string): string {
  return new Date(instant).toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
}

export function formatElapsed(startedAt: string, now: Date): string {
  const minutes = Math.max(
    0,
    Math.floor((now.getTime() - Date.parse(startedAt)) / 60000),
  );
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}時間${minutes % 60}分` : `${minutes}分`;
}

export function formatYen(amount: number): string {
  return `${amount.toLocaleString("ja-JP")}円`;
}

export function formatManYen(amount: number): string {
  return `${(amount / 10000).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万円`;
}
