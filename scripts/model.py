"""Download, verify or serve the pinned local Hy-MT3 model. No network on startup."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from translate import MODEL

BASE = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache")) / "isoline"
WEIGHTS = BASE / "models/Hy-MT3-7B" / MODEL["file"]
URL = "https://huggingface.co/{id}/resolve/{revision}/{file}".format(**MODEL)
SHA256 = "e08a5098918c6615e1a84fbe714637237bfdc832e17761bdde4bb65878eb17c9"
RUNTIME = BASE / "llama-b13759"
BIN = RUNTIME / "llama-b13759/llama-server"
CUDA = "cudart-llama-b13759-bin-ubuntu-cuda-12.8-x64"
ARCHIVES = {
    CUDA: "7097649bc012bba485ee3b5af667a6ac4636a0be06e7b9577d867ba0ef0ffd95",
    "llama-b13759-bin-ubuntu-cuda-12.8-x64": "45224ae2ab953f443fb8ec495dba65424c2ee3fc1aed9985ae8bb7d688ae17a6",
}


def verify(path, sha):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(4 * 1024 * 1024), b""):
            h.update(block)
    if h.hexdigest() != sha:
        raise ValueError(f"Checksum mismatch for {path}")
    return path


def download(url, path, sha):
    if path.exists():
        return verify(path, sha)
    path.parent.mkdir(exist_ok=True, parents=True)
    partial = path.with_suffix(path.suffix + ".partial")
    subprocess.run(["curl", "-fsSL", "--proto", "=https", "--retry", "3", "-C", "-",
                    "-o", partial, url], check=True)
    verify(partial, sha).replace(path)
    return path


def runtime():
    if BIN.exists():
        return
    if sys.platform != "linux" or os.uname().machine != "x86_64":
        raise ValueError("Use an installed llama-server on this platform")
    RUNTIME.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=RUNTIME) as work:
        for name, sha in ARCHIVES.items():
            filename = name + ".tar.gz"
            url = "https://github.com/ggml-org/llama.cpp/releases/download/b13759/" + filename
            archive = download(url, Path(work) / filename, sha)
            subprocess.run(["tar", "xzf", archive, "-C", work], check=True)
        for folder in (CUDA, BIN.parent.name):
            if not (RUNTIME / folder).exists():
                (Path(work) / folder).rename(RUNTIME / folder)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest="action", required=True)
    install = sub.add_parser("install")
    install.add_argument("--cuda", action="store_true", help="also install llama.cpp for Linux x86-64 CUDA 12.8")
    sub.add_parser("status")
    run = sub.add_parser("serve")
    run.add_argument("--cpu", action="store_true")
    run.add_argument("--slots", type=int, choices=range(1, 17), default=8)
    args = ap.parse_args()
    if args.action == "install":
        download(URL, WEIGHTS, SHA256)
        if args.cuda:
            runtime()
    elif WEIGHTS.exists():
        verify(WEIGHTS, SHA256)
    server = str(BIN) if BIN.is_file() else shutil.which("llama-server")
    if args.action != "serve":
        return dict(ok=True, model=MODEL, verified=WEIGHTS.is_file(), server=server)
    if not WEIGHTS.is_file() or not server:
        raise ValueError("Missing model or llama-server. See docs/translation.md")
    env = os.environ.copy()
    if server == str(BIN):
        libs = [str(RUNTIME / CUDA), str(BIN.parent)]
        if env.get("LD_LIBRARY_PATH"):
            libs.append(env["LD_LIBRARY_PATH"])
        env["LD_LIBRARY_PATH"] = os.pathsep.join(libs)
    os.execve(server, [server, "--host", "127.0.0.1", "--port", "8797", "--alias", "hy-mt3",
                       "--model", str(WEIGHTS), "-ngl", "0" if args.cpu else "99", "--threads", "8",
                       "-c", str(args.slots * 4096), "-np", str(args.slots),
                       "--jinja", "--no-webui"], env)


if __name__ == "__main__":
    try:
        print(json.dumps(main()))
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        print(json.dumps(dict(ok=False, error=str(exc))))
        sys.exit(1)
