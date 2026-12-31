const decode = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const encode = (value: Uint8Array) => btoa(String.fromCharCode(...value));

export class WebCryptoSecretSealer {
  private keyPromise: Promise<CryptoKey> | null = null;

  constructor(
    private readonly keyBase64: string | undefined,
    private readonly keyName: string,
  ) {}

  private key(): Promise<CryptoKey> {
    if (this.keyPromise) return this.keyPromise;
    this.keyPromise = Promise.resolve().then(() => {
      const message = `${this.keyName} must be set to a Base64-encoded 32-byte key`;
      if (!this.keyBase64) throw new Error(message);
      let keyBytes: Uint8Array;
      try {
        keyBytes = decode(this.keyBase64);
      } catch {
        throw new Error(message);
      }
      if (keyBytes.byteLength !== 32) throw new Error(message);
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

  async seal(plainText: string): Promise<string> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        await this.key(),
        new TextEncoder().encode(plainText),
      ),
    );
    const payload = new Uint8Array(iv.length + encrypted.length);
    payload.set(iv);
    payload.set(encrypted, iv.length);
    return encode(payload);
  }

  async open(ciphertext: string): Promise<string> {
    const payload = decode(ciphertext);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: payload.slice(0, 12) },
      await this.key(),
      payload.slice(12),
    );
    return new TextDecoder().decode(plain);
  }
}
