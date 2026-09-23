/** Internal session-KEK storage. Production code sets it via vault-keys;
 *  the test bridge reads it for equality assertions. Never persisted. */
let kek: Uint8Array | null = null;

export function set(v: Uint8Array | null): void {
  kek = v;
}

export function get(): Uint8Array | null {
  return kek;
}
