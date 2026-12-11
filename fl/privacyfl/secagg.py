"""Secure aggregation, teaching simulation (FL_ARCHITECTURE 15).

Pairwise masking over a fixed-point field. Each pair of nodes derives a
shared X25519 secret; the coordinator relays the public keys. A pairwise
mask stream is HKDF-SHA256 from the shared secret and the round number.
Node *i* sends ``n_i * w_i`` (and ``n_i * b_i``) in fixed point (scale
2**16, modulus 2**48) plus ``+ sum_{j>i} m_ij - sum_{j<i} m_ji``. Masks
cancel in the sum, so the coordinator recovers ``sum n_i * w_i`` without
ever holding an individual plain update.

Honest limits, stated in the UI and README: keys are relayed through the
coordinator unauthenticated, so a malicious coordinator could
man-in-the-middle the exchange. This is a teaching simulation, not
production cryptography. X25519 is implemented here in pure Python
(RFC 7748 scalar multiplication) because ``cryptography`` is not a backend
dependency; pure-Python scalar multiplication is slow (seconds per pair)
but the demo has at most 4 nodes and one key exchange per session.

Failures are not recovered: any missing masked update drops the round.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets

# Fixed-point parameters (architecture §15). The modulus 2**48 leaves room
# for sums: honest n*w values are below 100000 * 5 * 2**16 << 2**48.
SCALE = 1 << 16
MODULUS = 1 << 48

# X25519 field prime and curve coefficient (RFC 7748).
_P = (1 << 255) - 19
_A24 = 121665


def x25519(sk: bytes, u: bytes = b"\x09" + b"\x00" * 31) -> bytes:
    """RFC 7748 X25519 scalar multiplication, pure Python."""
    if len(sk) != 32 or len(u) != 32:
        raise ValueError("x25519 inputs must be 32 bytes")
    k = bytearray(sk)
    k[0] &= 248
    k[31] &= 127
    k[31] |= 64
    scalar = int.from_bytes(k, "little")
    x1 = int.from_bytes(u, "little") & ((1 << 255) - 1)
    x2, z2 = 1, 0
    x3, z3 = x1, 1
    swap = 0
    for t in range(254, -1, -1):
        bit = (scalar >> t) & 1
        swap ^= bit
        if swap:
            x2, x3 = x3, x2
            z2, z3 = z3, z2
        swap = bit
        a = (x2 + z2) % _P
        aa = (a * a) % _P
        b = (x2 - z2) % _P
        bb = (b * b) % _P
        e = (aa - bb) % _P
        c = (x3 + z3) % _P
        d = (x3 - z3) % _P
        da = (d * a) % _P
        cb = (c * b) % _P
        x3 = ((da + cb) * (da + cb)) % _P
        z3 = (x1 * ((da - cb) * (da - cb))) % _P
        x2 = (aa * bb) % _P
        z2 = (e * (aa + _A24 * e)) % _P
    if swap:
        x2, x3 = x3, x2
        z2, z3 = z3, z2
    result = (x2 * pow(z2, _P - 2, _P)) % _P
    return result.to_bytes(32, "little")


def generate_keypair() -> tuple[bytes, bytes]:
    """Return (private_key, public_key)."""
    sk = secrets.token_bytes(32)
    return sk, x25519(sk)


def _hkdf_sha256(ikm: bytes, info: bytes, length: int = 48) -> bytes:
    """HKDF-SHA256 (RFC 5869), extract then expand."""
    prk = hmac.new(b"\x00" * 32, ikm, hashlib.sha256).digest()
    out = b""
    t = b""
    counter = 1
    while len(out) < length:
        t = hmac.new(prk, t + info + bytes([counter]), hashlib.sha256).digest()
        out += t
        counter += 1
    return out[:length]


def pairwise_secret(own_sk: bytes, peer_pk: bytes) -> bytes:
    """Shared secret with a peer: X25519 then HKDF (order independent)."""
    return _hkdf_sha256(x25519(own_sk, peer_pk), b"privacyfl-secagg-v1", 48)


def to_fixed(x: float) -> int:
    """Float to fixed point modulo MODULUS (scale 2**16)."""
    return round(x * SCALE) % MODULUS


def from_fixed(x: int) -> float:
    """Fixed point (mod MODULUS, signed) back to float."""
    v = x % MODULUS
    if v >= MODULUS // 2:
        v -= MODULUS
    return v / SCALE


def mask_stream(shared: bytes, round_no: int) -> list[int]:
    """Six mask values (5 weights + intercept) from a pairwise secret."""
    stream = _hkdf_sha256(shared, f"round:{round_no}".encode(), 6 * 6)
    # 6 bytes per value, interpreted mod MODULUS (2**48).
    return [int.from_bytes(stream[i * 6 : (i + 1) * 6], "little") % MODULUS for i in range(6)]


def masked_vector(
    values6: list[float],
    n: int,
    *,
    own_id: str,
    peer_pks: dict[str, bytes],
    order: list[str],
    round_no: int,
    own_sk: bytes,
) -> list[int]:
    """Return the 6 masked fixed-point integers this node sends."""
    masked = [to_fixed(n * float(v)) for v in values6]
    index = {node_id: i for i, node_id in enumerate(order)}
    my_index = index[own_id]
    for peer_id, pk in peer_pks.items():
        if peer_id == own_id:
            continue
        shared = pairwise_secret(own_sk, pk)
        masks = mask_stream(shared, round_no)
        sign = 1 if index[peer_id] > my_index else -1
        for k in range(6):
            masked[k] = (masked[k] + sign * masks[k]) % MODULUS
    return masked


__all__ = [
    "MODULUS",
    "SCALE",
    "from_fixed",
    "generate_keypair",
    "mask_stream",
    "masked_vector",
    "pairwise_secret",
    "to_fixed",
    "x25519",
]
