const twoDigits = (value: number) => String(value).padStart(2, "0");

export function taskTimeLabel(iso: string, now: Date): string {
  const at = new Date(iso);
  const time = `${twoDigits(at.getHours())}:${twoDigits(at.getMinutes())}`;
  return at.toDateString() === now.toDateString()
    ? time
    : `${at.getMonth() + 1}/${at.getDate()} ${time}`;
}
