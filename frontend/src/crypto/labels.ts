/** HKDF domain-separation labels — constants in ONE file (AGENT.md §7). */
export const LABELS = {
  /** PWK = HKDF(Argon2id(passphrase)) — ADR-003. */
  PWK: 'vault/pwk/v1',
  /** Filename encryption context. */
  META: 'vault/meta/v1',
  /** DEK wrap context (KEK wraps DEKs). */
  DEK_WRAP: 'vault/dek/v1',
  /** Share-key re-wrap context. */
  SHARE: 'vault/share/v1',
} as const;

export type Label = (typeof LABELS)[keyof typeof LABELS];
