import type { ExternalServiceTokenSealer } from "../../domain/usecase/adapter-interface/externalServiceTokenSealer";
import { WebCryptoSecretSealer } from "../webCryptoSecretSealer";

export class WebCryptoExternalServiceTokenSealer
  implements ExternalServiceTokenSealer
{
  private readonly sealer: WebCryptoSecretSealer;

  constructor(keyBase64: string | undefined) {
    this.sealer = new WebCryptoSecretSealer(
      keyBase64,
      "EXTERNAL_SERVICE_TOKEN_KEY",
    );
  }

  seal(plainText: string): Promise<string> {
    return this.sealer.seal(plainText);
  }

  open(ciphertext: string): Promise<string> {
    return this.sealer.open(ciphertext);
  }
}
