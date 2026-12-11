/**
 * Vault event hooks (FL v1.2, FL-D39). Existing vault flows call
 * notifyVaultEvent(kind) ONLY after the server operation succeeds. The
 * kind and nothing else is passed -- no file id, name or category crosses
 * into the FL layer. The mounted VaultNodeProvider (if any) turns it into
 * a data_event{kind} frame; with no provider mounted this is a no-op.
 */
import type { DataEventKind } from '../engine/protocol';

type Listener = (kind: DataEventKind) => void;

const listeners = new Set<Listener>();

export function subscribeVaultEvents(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// ---- shell status chip state ("Learning - round N") ---------------------
// Kept here (not in the provider) so the shell can read it without pulling
// the FL engine chunk into the main bundle. The provider updates it.

export interface ShellChipState {
  connected: boolean;
  round: number | null;
}

let chip: ShellChipState = { connected: false, round: null };
const chipListeners = new Set<() => void>();

export function setShellChip(connected: boolean, round: number | null): void {
  if (chip.connected === connected && chip.round === round) return;
  chip = { connected, round };
  for (const fn of chipListeners) fn();
}

export function getShellChipState(): ShellChipState {
  return chip;
}

export function subscribeShellChip(listener: () => void): () => void {
  chipListeners.add(listener);
  return () => {
    chipListeners.delete(listener);
  };
}

export function notifyVaultEvent(kind: DataEventKind): void {
  for (const listener of listeners) {
    try {
      listener(kind);
    } catch {
      /* a broken listener must never break the vault action */
    }
  }
}
