#!/usr/bin/env python3
"""Generate clearly fake vault-demo files (Phase 6).

Every file carries a visible SYNTHETIC / SPECIMEN banner and only
invented values. Identifier-like strings use reserved, non-assignable
shapes so they cannot belong to a real person:

- Aadhaar-shaped numbers use 0000/1111-style blocks (a real Aadhaar
  starts 2-9 and passes Verhoeff; ours fail both on purpose).
- PAN-shaped strings use the letter block ``ZZZZZ`` (no real PAN series).
- IFSC-shaped strings use ``ZZZZ0`` (no real IFSC starts with ZZZZ).
- Account numbers are short sequential digits (``...0001``).

The browser classifier (frontend/src/crypto/classifier.ts) triggers on
filename tokens and on Verhoeff-valid Aadhaar / PAN / IFSC regexes in
text. Expected categories are listed per file so the demo upload picks
the right risk row; values that should NOT trigger a content rule use
the reserved shapes above.

Usage:  python scripts/make_demo_files.py [OUT_DIR]
OUT_DIR defaults to ./demo-files. Safe to re-run (overwrites).
"""

from __future__ import annotations

import csv
import io
import sys
from pathlib import Path

BANNER = "SYNTHETIC SPECIMEN - NOT REAL DATA - DEMO ONLY\n"

FILES: dict[str, str] = {}


def _text(body: str) -> str:
    return BANNER + body


# Identity: filename token "aadhaar" -> Identity @0.55. The number uses
# 0000 blocks, so the Verhoeff content rule correctly does NOT fire.
FILES["synthetic_aadhaar_card.txt"] = _text(
    "Aadhaar-style card (SYNTHETIC)\n"
    "Name: Specimen Person\n"
    "Number (fictional): 0000 1111 2222\n"
    "This is not a real identity document.\n"
)

# Identity: filename token "pan" -> Identity @0.55. PAN uses ZZZZZ block.
FILES["synthetic_pan_card.txt"] = _text(
    "PAN-style card (SYNTHETIC)\n"
    "Name: Specimen Person\n"
    "Number (fictional): ZZZZZ0000Z\n"
    "Not a real tax document.\n"
)

# Financial: filename token "bank" -> Financial @0.55. ZZZZ0 IFSC shape.
FILES["synthetic_bank_statement.txt"] = _text(
    "Bank statement (SYNTHETIC)\n"
    "Account (fictional): 000000000001\n"
    "IFSC (fictional): ZZZZ0000001\n"
    "Balance example: 1,234.00\n"
    "All figures are invented for a demo.\n"
)

# Financial: content rule IFSC_RE matches ZZZZ0... -> Financial @0.8.
FILES["ifsc_note.txt"] = _text(
    "Transfer note (SYNTHETIC)\n"
    "IFSC example: ZZZZ0123456\n"
    "Amount example: 500.00\n"
    "Invented values only.\n"
)

# Medical: filename token "medical" -> Medical @0.55.
FILES["synthetic_medical_report.txt"] = _text(
    "Medical report (SYNTHETIC)\n"
    "Patient: Specimen Person\n"
    "Finding (example): all values normal\n"
    "No real patient is described.\n"
)

# Communication: plain text, no rule fires -> fallback Communication @0.3.
FILES["synthetic_chat_export.txt"] = _text(
    "chat export (SYNTHETIC)\n"
    "Specimen Person: hello from the demo\n"
    "Friend: this file is fake, upload me to the vault demo\n"
)

# CSV: filename token "invoice" -> Financial @0.55.
buf = io.StringIO()
w = csv.writer(buf, lineterminator="\n")
w.writerow(["SYNTHETIC SPECIMEN - NOT REAL DATA - DEMO ONLY"])
w.writerow(["invoice_no", "item", "amount"])
w.writerow(["INV-0001", "Specimen widget", "100.00"])
w.writerow(["INV-0002", "Demo service", "250.00"])
FILES["synthetic_invoice.csv"] = buf.getvalue()

# Location: filename token "travel" -> Location @0.55.
FILES["synthetic_travel_log.txt"] = _text(
    "Travel log (SYNTHETIC)\n"
    "2026-01-01 09:00 Specimen City (fictional)\n"
    "2026-01-01 10:00 Demo Town (fictional)\n"
)

# Minimal PDF-shaped file (classifier sniffs %PDF magic; content rules
# skip PDFs, so the filename token decides: "report" -> Medical @0.55).
FILES["synthetic_medical_report.pdf"] = (
    "%PDF-1.4\n"
    "% SYNTHETIC SPECIMEN - NOT REAL DATA - DEMO ONLY\n"
    "1 0 obj<<>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
)

EXPECTED = {
    "synthetic_aadhaar_card.txt": "Identity (filename token; number is Verhoeff-invalid on purpose)",
    "synthetic_pan_card.txt": "Identity (filename token; ZZZZZ block is not a real PAN series)",
    "synthetic_bank_statement.txt": "Financial (filename token; ZZZZ0 IFSC shape)",
    "ifsc_note.txt": "Financial (content IFSC_RE @0.8)",
    "synthetic_medical_report.txt": "Medical (filename token)",
    "synthetic_chat_export.txt": "Communication (fallback @0.3, no rule fires)",
    "synthetic_invoice.csv": "Financial (filename token)",
    "synthetic_travel_log.txt": "Location (filename token)",
    "synthetic_medical_report.pdf": "Medical (PDF magic sniffed; filename token)",
}


def main(argv: list[str]) -> int:
    out = Path(argv[1]) if len(argv) > 1 else Path("demo-files")
    out.mkdir(parents=True, exist_ok=True)
    for name, content in FILES.items():
        (out / name).write_text(content, encoding="utf-8", newline="\n")
        print(f"{name}  ->  {EXPECTED[name]}")
    print(f"\nWrote {len(FILES)} synthetic files to {out}/")
    print("All values are invented. No real person's data is used.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
