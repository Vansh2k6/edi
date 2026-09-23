/** Typed crypto errors — never raw exceptions to the UI (AGENT.md §7). */
export class VaultCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VaultCryptoError';
  }
}

export class WrongPassphrase extends VaultCryptoError {}
export class TamperedCiphertext extends VaultCryptoError {}
export class ChecksumMismatch extends VaultCryptoError {}
