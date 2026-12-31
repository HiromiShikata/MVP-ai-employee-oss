import type { SealedTwoFactorSecret } from "../domain/entity/twoFactorCredential";
import type { TwoFactorSecretSealer } from "../domain/usecase/adapter-interface/twoFactorSecretSealer";

const decode = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const encode = (value: Uint8Array) => btoa(String.fromCharCode(...value));

export class WebCryptoTwoFactorSecretSealer implements TwoFactorSecretSealer {
  private keyPromise: Promise<CryptoKey> | null = null;
  private readonly keyBase64?: string;

  constructor(keyBase64?: string) {
    this.keyBase64 = keyBase64;
  }

  private key(): Promise<CryptoKey> {
    if (this.keyPromise) return this.keyPromise;
    this.keyPromise = Promise.resolve().then(() => {
      if (!this.keyBase64) {
        throw new Error(
          "TWO_FACTOR_SECRET_KEY must be set to a Base64-encoded 32-byte key",
        );
      }
      let keyBytes: Uint8Array;
      try {
        keyBytes = decode(this.keyBase64);
      } catch {
        throw new Error(
          "TWO_FACTOR_SECRET_KEY must be set to a Base64-encoded 32-byte key",
        );
      }
      if (keyBytes.byteLength !== 32) {
        throw new Error(
          "TWO_FACTOR_SECRET_KEY must be set to a Base64-encoded 32-byte key",
        );
      }
      return crypto.subtle.importKey(
        "raw",
        keyBytes,
        { name: "AES-GCM" },
        false,
        ["encrypt", "decrypt"],
      );
    });
    return this.keyPromise;
  }

  async seal(secretBase32: string): Promise<SealedTwoFactorSecret> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        await this.key(),
        new TextEncoder().encode(secretBase32),
      ),
    );
    const payload = new Uint8Array(iv.length + encrypted.length);
    payload.set(iv);
    payload.set(encrypted, iv.length);
    return { ciphertext: encode(payload) };
  }
  async open(sealed: SealedTwoFactorSecret): Promise<string> {
    const payload = decode(sealed.ciphertext);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: payload.slice(0, 12) },
      await this.key(),
      payload.slice(12),
    );
    return new TextDecoder().decode(plain);
  }
}
