/**
 * VaultNodeProvider (FL v1.2, FL-D37). Mounted once in the signed-in
 * shell. The WebSocket, engine and global model live inside useVaultNode
 * (refs/locals, memory only) -- never in React state. This provider only
 *
 *  - exposes the hook's public surface (receipts, counters, status) to the
 *    Learn page and the shell chip,
 *  - keeps the vault-event subscription alive (inside the hook) so
 *    notifyVaultEvent('upload') from any vault flow reaches the socket,
 *  - mirrors the latest round into a tiny module counter the shell chip
 *    reads without re-rendering the whole tree.
 *
 * Lazy by construction: App.tsx lazy-loads LearnPage, and this provider
 * component itself is only imported by AppShell through a lazy chunk, so
 * the FL engine never enters the main bundle until the user opens Learn.
 */
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';

import { useVaultNode, type VaultNodePublic } from './useVaultNode';
import { setShellChip } from './notify';

const VaultNodeContext = createContext<VaultNodePublic | null>(null);

export function VaultNodeProvider({ children }: { children: ReactNode }) {
  const node = useVaultNode();
  const lastRoundRef = useRef<number | null>(null);
  void lastRoundRef;

  useEffect(() => {
    const round = node.counters.lastRound;
    if (round !== lastRoundRef.current) lastRoundRef.current = round;
    setShellChip(node.connected, round);
  }, [node.counters.lastRound, node.connected]);

  return <VaultNodeContext.Provider value={node}>{children}</VaultNodeContext.Provider>;
}

export function useVaultNodeContext(): VaultNodePublic {
  const ctx = useContext(VaultNodeContext);
  if (!ctx) {
    throw new Error('useVaultNodeContext must be used inside VaultNodeProvider');
  }
  return ctx;
}

export default VaultNodeProvider;
