"""Portable deterministic PRNG shared by Python and (later) TypeScript.

Reproduces the JavaScript reference in ``FL_ARCHITECTURE.md`` section 5.2:
FNV-1a 32-bit, mulberry32, Box-Muller gaussian and Fisher-Yates shuffle.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from typing import TypeVar

T = TypeVar("T")

_U32 = 0xFFFFFFFF
_FNV_OFFSET = 0x811C9DC5
_FNV_PRIME = 0x01000193


def to_u32(x: int) -> int:
    return x & _U32


def to_i32(x: int) -> int:
    x &= _U32
    return x - 0x100000000 if x >= 0x80000000 else x


def imul(a: int, b: int) -> int:
    """JavaScript ``Math.imul``: 32-bit signed multiply."""
    return to_i32(to_u32(a) * to_u32(b))


def _bxor(a: int, b: int) -> int:
    return to_i32(to_u32(a) ^ to_u32(b))


def _bor(a: int, b: int) -> int:
    return to_i32(to_u32(a) | to_u32(b))


def _ushr(a: int, n: int) -> int:
    return to_u32(a) >> n


def fnv1a32(text: str) -> int:
    """FNV-1a over UTF-8 bytes, 32-bit wrap."""
    h = _FNV_OFFSET
    for byte in text.encode("utf-8"):
        h ^= byte
        h = to_u32(h * _FNV_PRIME)
    return h


def stream_seed(session_seed: int, profile: str, purpose: str) -> int:
    """Stream seed = fnv1a32("{session_seed}|{profile}|{purpose}")."""
    return fnv1a32(f"{session_seed}|{profile}|{purpose}")


def mulberry32(seed: int) -> Callable[[], float]:
    """Return a unit-interval generator matching the JS reference exactly."""
    state = to_u32(seed)

    def next_unit() -> float:
        nonlocal state
        state = to_u32(state + 0x6D2B79F5)
        t = state
        t = imul(_bxor(t, _ushr(t, 15)), _bor(t, 1))
        t = _bxor(t, t + imul(_bxor(t, _ushr(t, 7)), _bor(t, 61)))
        return _ushr(_bxor(t, _ushr(t, 14)), 0) / 4294967296.0

    return next_unit


def gaussian_uv(u1: float, u2: float) -> float:
    """Box-Muller from two uniform draws; u1 is clamped away from zero."""
    return math.sqrt(-2.0 * math.log(max(u1, 1e-12))) * math.cos(2.0 * math.pi * u2)


def gaussian(next_unit: Callable[[], float]) -> float:
    """One gaussian sample using two draws."""
    return gaussian_uv(next_unit(), next_unit())


def shuffle(next_unit: Callable[[], float], items: Sequence[T]) -> list[T]:
    """Fisher-Yates shuffle driven by the same PRNG."""
    out = list(items)
    for i in range(len(out) - 1, 0, -1):
        j = int(next_unit() * (i + 1))
        if j < 0:
            j = 0
        elif j > i:
            j = i
        out[i], out[j] = out[j], out[i]
    return out
