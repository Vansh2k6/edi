/** Test-only bridge: exposes the session KEK for equality assertions.
 *  Never imported by production code. */
import { _sessionKekForTest } from '../crypto/vault-keys';

export function getRecoveryKekForTest(): Uint8Array {
  const v = _sessionKekForTest();
  if (!v) throw new Error('vault locked');
  return v;
}
