export const SLACK_SIGNATURE_MAX_AGE_SECONDS = 300;

const hexOf = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

function constantTimeEquals(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function slackRequestSignatureValid(input: {
  signingSecret: string;
  timestampHeader: string | null;
  signatureHeader: string | null;
  body: string;
  nowSeconds: number;
}): Promise<boolean> {
  if (input.timestampHeader === null || input.signatureHeader === null)
    return false;
  if (!/^\d+$/.test(input.timestampHeader)) return false;
  const timestamp = Number(input.timestampHeader);
  if (Math.abs(input.nowSeconds - timestamp) > SLACK_SIGNATURE_MAX_AGE_SECONDS)
    return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(input.signingSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`v0:${input.timestampHeader}:${input.body}`),
  );
  return constantTimeEquals(`v0=${hexOf(mac)}`, input.signatureHeader);
}
