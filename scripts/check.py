"""Verify the supplied Atlas package before running its read-only rebuild."""

import hashlib
import subprocess
import sys
from pathlib import Path


ATLAS = Path(__file__).resolve().parents[1] / "research" / "atlas-2026-12-29"
MANIFEST_SHA256 = "aadebb03a6d8290758dc3bab21b86143ed7d255480894da0264f756ec199e924"


def verify(name: str, expected: str) -> None:
    actual = hashlib.sha256((ATLAS / name).read_bytes()).hexdigest()
    if actual != expected:
        raise ValueError(f"Atlas SHA-256 mismatch for {name}. Expected {expected}, got {actual}.")


def verify_archive() -> int:
    verify("SHA256SUMS.txt", MANIFEST_SHA256)
    entries = (ATLAS / "SHA256SUMS.txt").read_text(encoding="utf-8").splitlines()
    for entry in entries:
        digest, name = entry.split(maxsplit=1)
        verify(name, digest)
    return len(entries)


def main() -> None:
    count = verify_archive()
    print(f"Verified the Atlas manifest and {count} files.", flush=True)
    subprocess.run([sys.executable, "-I", "tools/build.py"], cwd=ATLAS, check=True)


if __name__ == "__main__":
    main()
