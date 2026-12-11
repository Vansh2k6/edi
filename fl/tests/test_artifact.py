"""Artifact integrity tests: content hash and HMAC (FL_ARCHITECTURE.md 6.6)."""

from __future__ import annotations

import pytest

from privacyfl.artifact import (
    ArtifactError,
    build_artifact,
    compute_content_sha256,
    model_sha256,
    verify_artifact,
)

KEY = b"unit-test-key"


def _artifact() -> dict:
    return build_artifact(
        w=[0.3, 0.2, 0.1, 0.15, 0.18],
        b=0.05,
        version="test",
        trained_on="synthetic-profiles:bank",
        rounds=15,
        seed=42,
        metrics={"mae_points": 1.0, "r2": 0.9, "high_risk_acc": 0.95},
        key=KEY,
    )


def test_valid_artifact_verifies() -> None:
    verify_artifact(_artifact(), key=KEY)


def test_tampered_weight_fails_content_hash() -> None:
    artifact = _artifact()
    artifact["coef"][0] = 0.999
    with pytest.raises(ArtifactError, match="content_sha256"):
        verify_artifact(artifact, key=KEY)


def test_recomputed_hash_without_hmac_is_rejected() -> None:
    """Forgery: edit weights, recompute content hash, keep the old HMAC."""
    artifact = _artifact()
    artifact["coef"][0] = 0.999
    artifact["content_sha256"] = compute_content_sha256(artifact)
    with pytest.raises(ArtifactError, match="hmac"):
        verify_artifact(artifact, key=KEY)


def test_wrong_feature_order_is_rejected() -> None:
    artifact = _artifact()
    artifact["feature_order"] = ["wrong"]
    with pytest.raises(ArtifactError, match="feature_order"):
        verify_artifact(artifact, key=KEY)


def test_wrong_key_fails_hmac() -> None:
    artifact = _artifact()
    with pytest.raises(ArtifactError, match="hmac"):
        verify_artifact(artifact, key=b"other-key")


def test_model_sha256_is_deterministic() -> None:
    first = model_sha256([0.1, 0.2, 0.3, 0.4, 0.5], 0.05)
    second = model_sha256([0.1, 0.2, 0.3, 0.4, 0.5], 0.05)
    assert first == second
    assert len(first) == 64


def test_model_sha256_changes_with_weights() -> None:
    assert model_sha256([0.1, 0.2, 0.3, 0.4, 0.5], 0.05) != model_sha256(
        [0.1, 0.2, 0.3, 0.4, 0.6], 0.05
    )
