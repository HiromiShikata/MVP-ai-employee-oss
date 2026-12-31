import { describe, expect, it } from "vitest";

import { WebCryptoTwoFactorSecretSealer } from "./twoFactorSecretSealer";

describe("WebCryptoTwoFactorSecretSealer", () => {
  it.each([
    { label: "unset", key: undefined },
    { label: "invalid", key: "not-a-32-byte-base64-key" },
  ])("refuses to seal when the secret key is $label", async ({ key }) => {
    await expect(
      (async () => {
        const sealer = new WebCryptoTwoFactorSecretSealer(key);
        await sealer.seal("JBSWY3DPEHPK3PXP");
      })(),
    ).rejects.toThrow("TWO_FACTOR_SECRET_KEY");
  });
});
