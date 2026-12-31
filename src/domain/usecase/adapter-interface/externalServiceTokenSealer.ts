export interface ExternalServiceTokenSealer {
  seal(plainText: string): Promise<string>;
  open(ciphertext: string): Promise<string>;
}
