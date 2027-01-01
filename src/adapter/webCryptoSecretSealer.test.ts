import { describe, expect, it } from "vitest";
import { WebCryptoExternalServiceTokenSealer } from "./external-service/externalServiceTokenSealer";

const KEY = btoa("0123456789abcdef0123456789abcdef");

describe("WebCryptoExternalServiceTokenSealer", () => {
  it("round-trips a token and never returns the plain text in the ciphertext", async () => {
    const sealer = new WebCryptoExternalServiceTokenSealer(KEY);
    const sealed = await sealer.seal("xoxp-secret-token");
    expect(sealed).not.toContain("xoxp-secret-token");
    expect(await sealer.open(sealed)).toBe("xoxp-secret-token");
  });

  it.each([
    { name: "a missing key", key: undefined },
    { name: "a key that is not 32 bytes", key: btoa("short") },
  ])("refuses $name", async ({ key }) => {
    const sealer = new WebCryptoExternalServiceTokenSealer(key);
    await expect(sealer.seal("x")).rejects.toThrow(
      "EXTERNAL_SERVICE_TOKEN_KEY must be set",
    );
  });
});
