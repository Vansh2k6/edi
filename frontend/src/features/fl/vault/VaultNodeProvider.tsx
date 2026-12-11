import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useVaultNode, type VaultNodePublic } from './useVaultNode';
import { setShellChip } from './notify';
import { getVaultConsent, giveVaultConsent, requestVaultParticipation, withdrawVaultConsent } from './vaultApi';

export interface AutomaticVaultNode extends VaultNodePublic {
  consented: boolean | null;
  participationMessage: string;
  acceptConsent: () => Promise<void>;
  withdrawConsent: () => Promise<void>;
}

const VaultNodeContext = createContext<AutomaticVaultNode | null>(null);

export function VaultNodeProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const node = useVaultNode();
  const nodeRef = useRef(node);
  nodeRef.current = node;
  const [consented, setConsented] = useState<boolean | null>(null);
  const [participationMessage, setMessage] = useState('Checking FL consent…');
  const generation = useRef(0);

  useEffect(() => {
    let stopped = false;
    void getVaultConsent().then(value => {
      if (!stopped) {
        setConsented(value.consent);
        setMessage(value.consent ? 'Finding the active Head session…' : 'Participation is off until you give consent.');
      }
    }).catch(() => { if (!stopped) { setConsented(false); setMessage('Participation is off.'); } });
    return () => { stopped = true; };
  }, []);

  useEffect(() => {
    if (!enabled || !consented) return;
    let stopped = false;
    let busy = false;
    const epoch = generation.current;
    async function joinWhenReady() {
      if (busy || stopped) return;
      busy = true;
      try {
        const consent = await getVaultConsent();
        if (stopped || generation.current !== epoch) return;
        if (!consent.consent) {
          nodeRef.current.leave();
          setConsented(false);
          setMessage('Consent expired or was withdrawn.');
          return;
        }
        if (nodeRef.current.connected || nodeRef.current.status === 'connecting') return;
        const result = await requestVaultParticipation();
        if (stopped || generation.current !== epoch) return;
        if (result.status === 'ready') {
          setMessage(`Joining the Head session as ${result.profile}…`);
          nodeRef.current.join({ code: result.code, profile: result.profile, nTrain: result.n_train });
        } else {
          setMessage(result.status === 'waiting' ? result.reason : 'Learning is already active in another tab.');
        }
      } catch (error) {
        if (!stopped) setMessage(error instanceof Error ? error.message : 'Waiting to reconnect to Head…');
      } finally { busy = false; }
    }
    void joinWhenReady();
    const timer = setInterval(() => void joinWhenReady(), 5000);
    return () => { stopped = true; clearInterval(timer); };
  }, [enabled, consented]);

  useEffect(() => {
    if (!enabled) nodeRef.current.leave();
  }, [enabled]);

  useEffect(() => {
    setShellChip(node.connected, node.counters.lastRound);
    return () => setShellChip(false, null);
  }, [node.connected, node.counters.lastRound]);

  async function acceptConsent() {
    await giveVaultConsent('bank');
    setMessage('Finding the active Head session…');
    setConsented(true);
  }

  async function withdrawConsent() {
    generation.current += 1;
    nodeRef.current.leave();
    setMessage('Participation stopped. Withdrawing server consent…');
    await withdrawVaultConsent();
    setConsented(false);
    setMessage('Consent withdrawn. No further updates will be sent.');
  }

  return <VaultNodeContext.Provider value={{ ...node, consented, participationMessage, acceptConsent, withdrawConsent }}>
    {children}
  </VaultNodeContext.Provider>;
}

export function useVaultNodeContext(): AutomaticVaultNode {
  const context = useContext(VaultNodeContext);
  if (!context) throw new Error('useVaultNodeContext must be used inside VaultNodeProvider');
  return context;
}

export default VaultNodeProvider;
