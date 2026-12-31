export function queryParameterRead(name: string): string {
  return new URLSearchParams(window.location.search).get(name) ?? "";
}

export function queryParameterReplace(name: string, value: string): void {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  window.history.replaceState(null, "", `${url.pathname}${url.search}`);
}

export function queryValueEncode(value: string): string {
  return value.replace(/[%&#+=?]/g, (reserved) => encodeURIComponent(reserved));
}
