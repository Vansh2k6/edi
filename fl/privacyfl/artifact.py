"""JSON artifact with content hash and HMAC (FL_ARCHITECTURE.md 6.6)."""

from __future__ import annotations

import hashlib
import hmac
import json
import math
import os
import secrets
import warnings

from .policy import FEATURES


class ArtifactError(ValueError):
    """The artifact failed integrity or authenticity checks."""


def canonical_json_bytes(obj: object) -> bytes:
    return json.dumps(
        obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    ).encode("utf-8")


def _scaled(value: float) -> int:
    """JavaScript-style Math.round(value * 1e10) as an integer."""
    return math.floor(float(value) * 1e10 + 0.5)


def model_sha256(w, b) -> str:
    """Per-round model hash: sha256("v1|" + comma-joined scaled integers)."""
    values = [float(v) for v in w] + [float(b)]
    body = ",".join(str(_scaled(v)) for v in values)
    return hashlib.sha256(("v1|" + body).encode("ascii")).hexdigest()


def compute_content_sha256(artifact: dict) -> str:
    body = {k: v for k, v in artifact.items() if k not in ("content_sha256", "hmac")}
    return hashlib.sha256(canonical_json_bytes(body)).hexdigest()


def compute_hmac(artifact: dict, key: bytes) -> str:
    body = {k: v for k, v in artifact.items() if k != "hmac"}
    return hmac.new(key, canonical_json_bytes(body), hashlib.sha256).hexdigest()


_key_cache: bytes | None = None


def artifact_key() -> bytes:
    """Server key from ``FL_ARTIFACT_KEY`` or an ephemeral key with a warning."""
    global _key_cache
    if _key_cache is not None:
        return _key_cache
    raw = os.environ.get("FL_ARTIFACT_KEY")
    if raw:
        _key_cache = raw.encode("utf-8")
    else:
        _key_cache = secrets.token_bytes(32)
        warnings.warn(
            "FL_ARTIFACT_KEY is not set; using an ephemeral key. "
            "Artifacts will not verify after a restart.",
            RuntimeWarning,
            stacklevel=2,
        )
    return _key_cache


def build_artifact(
    *,
    w,
    b: float,
    version: str,
    trained_on: str,
    rounds: int,
    seed: int,
    metrics: dict,
    key: bytes | None = None,
    schema_version: int = 1,
) -> dict:
    artifact = {
        "schema_version": schema_version,
        "model_type": "linear_regression",
        "feature_order": list(FEATURES),
        "coef": [round(float(v), 10) for v in w],
        "intercept": round(float(b), 10),
        "version": version,
        "trained_on": trained_on,
        "rounds": int(rounds),
        "seed": int(seed),
        "metrics": dict(metrics),
    }
    artifact["content_sha256"] = compute_content_sha256(artifact)
    artifact["hmac"] = compute_hmac(artifact, key if key is not None else artifact_key())
    return artifact


def verify_artifact(artifact: dict, key: bytes | None = None) -> None:
    """Raise ``ArtifactError`` unless feature order, content hash and HMAC all match."""
    if list(artifact.get("feature_order", [])) != list(FEATURES):
        raise ArtifactError("feature_order mismatch")
    stored_content = artifact.get("content_sha256")
    if not isinstance(stored_content, str):
        raise ArtifactError("missing content_sha256")
    if compute_content_sha256(artifact) != stored_content:
        raise ArtifactError("content_sha256 mismatch")
    stored_hmac = artifact.get("hmac")
    if not isinstance(stored_hmac, str):
        raise ArtifactError("missing hmac")
    expected = compute_hmac(artifact, key if key is not None else artifact_key())
    if not hmac.compare_digest(expected, stored_hmac):
        raise ArtifactError("hmac mismatch")


__all__ = [
    "ArtifactError",
    "artifact_key",
    "build_artifact",
    "canonical_json_bytes",
    "compute_content_sha256",
    "compute_hmac",
    "model_sha256",
    "verify_artifact",
]
