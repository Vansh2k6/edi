"""Phase 5 secagg gates: equality ≤1e-4 (20 seeds), |r|<0.2, drop, no plain leak."""

from __future__ import annotations

import json
import math
import statistics

from privacyfl.fedavg import weighted_average
from privacyfl.model import LinearModel
from privacyfl.protocol import decode, encode
from privacyfl.secagg import (
    MODULUS,
    from_fixed,
    generate_keypair,
    masked_vector,
    pairwise_secret,
    to_fixed,
    x25519,
)


def _agg_masked(masked_list: list[list[int]], ns: list[int]) -> list[float]:
    summed = [0] * 6
    for m in masked_list:
        for k in range(6):
            summed[k] = (summed[k] + int(m[k])) % MODULUS
    total = sum(ns)
    return [from_fixed(v) / total for v in summed]


def test_x25519_rfc7748_vectors():
    # RFC 7748 §6.1 vectors (verified against rfc-editor.org).
    alice_sk = bytes.fromhex("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a")
    alice_pk = bytes.fromhex("8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a")
    bob_sk = bytes.fromhex("5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb")
    bob_pk = bytes.fromhex("de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f")
    shared = bytes.fromhex("4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742")
    assert x25519(alice_sk) == alice_pk
    assert x25519(bob_sk) == bob_pk
    assert x25519(alice_sk, bob_pk) == shared
    assert x25519(bob_sk, alice_pk) == shared


def test_x25519_agreement():
    sk1, pk1 = generate_keypair()
    sk2, pk2 = generate_keypair()
    s12 = x25519(sk1, pk2)
    s21 = x25519(sk2, pk1)
    assert s12 == s21
    assert len(s12) == 32


def test_masked_equals_plain_lead_20_seeds():
    # Deterministic honest values per node, 20 rounds acting as 20 seeds.
    profiles = ["bank", "hospital", "gov", "mobile"]
    ns = [480, 320, 240, 640]
    keys = {p: generate_keypair() for p in profiles}
    order = [f"{p}-1" for p in profiles]
    peer_pks = {f"{p}-1": keys[p][1] for p in profiles}
    assert pairwise_secret is not None
    worst = 0.0
    for rnd in range(1, 21):
        honest = []
        for idx, p in enumerate(profiles):
            honest.append(
                [0.1 * (idx + 1) + 0.01 * rnd * (k + 1) for k in range(5)]
                + [0.05 * rnd + 0.02 * idx]
            )
        masked = []
        for idx, p in enumerate(profiles):
            nid = f"{p}-1"
            masked.append(
                masked_vector(
                    honest[idx],
                    ns[idx],
                    own_id=nid,
                    peer_pks=peer_pks,
                    order=order,
                    round_no=rnd,
                    own_sk=keys[p][0],
                )
            )
        got = _agg_masked(masked, ns)
        models = [LinearModel(h[:5], h[5]) for h in honest]
        plain_model = weighted_average(models, ns)
        plain = [float(v) for v in plain_model.w] + [float(plain_model.b)]
        diff = max(abs(a - b) for a, b in zip(got, plain, strict=True))
        worst = max(worst, diff)
        assert diff <= 1e-4, (rnd, diff)
    assert worst <= 1e-4


def test_masked_uncorrelated_with_true():
    # Pearson r between masked values and true n*w across many samples.
    profiles = ["bank", "hospital"]
    ns = [480, 320]
    keys = {p: generate_keypair() for p in profiles}
    order = [f"{p}-1" for p in profiles]
    peer_pks = {f"{p}-1": keys[p][1] for p in profiles}
    trues: list[float] = []
    masks: list[float] = []
    for rnd in range(1, 31):
        for idx, p in enumerate(profiles):
            nid = f"{p}-1"
            val = 0.3 + 0.02 * rnd + 0.05 * idx
            mv = masked_vector(
                [val] * 5 + [val],
                ns[idx],
                own_id=nid,
                peer_pks=peer_pks,
                order=order,
                round_no=rnd,
                own_sk=keys[p][0],
            )
            for k in range(6):
                trues.append(ns[idx] * val)
                masks.append(float(mv[k]))

    def pearson(xs, ys):
        mx, my = statistics.mean(xs), statistics.mean(ys)
        num = sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True))
        den = math.sqrt(sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys))
        return num / den if den else 0.0

    r = pearson(trues, masks)
    assert abs(r) < 0.2, f"r={r}"


def test_protocol_masked_update_roundtrip():
    keys = {p: generate_keypair() for p in ("a", "b")}
    peer = {"a-1": keys["a"][1], "b-1": keys["b"][1]}
    mv = masked_vector(
        [0.1] * 5 + [0.2],
        100,
        own_id="a-1",
        peer_pks=peer,
        order=["a-1", "b-1"],
        round_no=1,
        own_sk=keys["a"][0],
    )
    frame = {
        "type": "masked_update",
        "round": 1,
        "masked": mv,
        "n": 100,
        "metrics": {"train_loss": 1.0, "global_mae_on_local_val": 2.0},
    }
    decoded = decode(encode(frame))
    assert decoded.type == "masked_update"
    assert list(decoded.masked) == mv  # type: ignore[attr-defined]
    # Key frames roundtrip too.
    import base64

    pub = base64.urlsafe_b64encode(keys["a"][1]).decode().rstrip("=")
    assert decode(encode({"type": "secagg_key", "pubkey": pub})).type == "secagg_key"
    kl = decode(encode({"type": "secagg_key_list", "keys": [pub, pub], "node_ids": ["a-1", "b-1"]}))
    assert kl.type == "secagg_key_list"


def test_no_plain_values_in_masked():
    # A masked integer must not equal the plain fixed-point value.
    keys = {p: generate_keypair() for p in ("a", "b")}
    peer = {"a-1": keys["a"][1], "b-1": keys["b"][1]}
    mv = masked_vector(
        [0.5] * 6,
        480,
        own_id="a-1",
        peer_pks=peer,
        order=["a-1", "b-1"],
        round_no=3,
        own_sk=keys["a"][0],
    )
    plain = to_fixed(480 * 0.5)
    assert mv != [plain] * 6
    assert all(isinstance(v, int) and 0 <= v < MODULUS for v in mv)
    assert json.dumps(mv)


# Coordinator-level secagg tests live in backend/tests/test_fl_secagg.py
# (they import `app`, which is only importable from the backend tree).
