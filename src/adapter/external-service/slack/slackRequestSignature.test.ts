import { describe, expect, it } from "vitest";
import { slackRequestSignatureValid } from "./slackRequestSignature";

const SECRET = "signing-secret-for-test";
const NOW = 1_767_000_000;

async function signed(
  timestamp: number,
  body: string,
  secret = SECRET,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`v0:${timestamp}:${body}`),
  );
  return `v0=${Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

describe("slackRequestSignatureValid", () => {
  const body = '{"type":"event_callback"}';
  it.each([
    {
      name: "accepts a correctly signed recent request",
      ts: NOW - 10,
      secret: SECRET,
      body,
      expected: true,
    },
    {
      name: "rejects a signature made with another secret",
      ts: NOW - 10,
      secret: "other",
      body,
      expected: false,
    },
    {
      name: "rejects a body changed after signing",
      ts: NOW - 10,
      secret: SECRET,
      body: '{"type":"x"}',
      expected: false,
    },
    {
      name: "rejects a request older than five minutes",
      ts: NOW - 301,
      secret: SECRET,
      body,
      expected: false,
    },
    {
      name: "rejects a request dated in the future by more than five minutes",
      ts: NOW + 301,
      secret: SECRET,
      body,
      expected: false,
    },
  ])("$name", async ({ ts, secret, body: sentBody, expected }) => {
    const signature = await signed(ts, body, SECRET);
    const valid = await slackRequestSignatureValid({
      signingSecret: SECRET,
      timestampHeader: String(ts),
      signatureHeader: await signed(ts, body, secret).then((value) =>
        secret === SECRET ? signature : value,
      ),
      body: sentBody,
      nowSeconds: NOW,
    });
    expect(valid).toBe(expected);
  });

  it("rejects missing headers and a non-numeric timestamp", async () => {
    const base = { signingSecret: SECRET, body, nowSeconds: NOW };
    expect(
      await slackRequestSignatureValid({
        ...base,
        timestampHeader: null,
        signatureHeader: "v0=x",
      }),
    ).toBe(false);
    expect(
      await slackRequestSignatureValid({
        ...base,
        timestampHeader: String(NOW),
        signatureHeader: null,
      }),
    ).toBe(false);
    expect(
      await slackRequestSignatureValid({
        ...base,
        timestampHeader: "abc",
        signatureHeader: "v0=x",
      }),
    ).toBe(false);
  });
});
