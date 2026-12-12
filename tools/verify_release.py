"""Verify the Pages download, update manifest and optional Android metadata."""
import argparse
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SIGNER = "772db9f5b824692fc43c7b23cacb1c3f79002c57bed41160c938849b84c1b16a"


def require(condition, error):
    if not condition:
        raise ValueError(error)


def verify(root, android=False):
    folder = root / "app"
    info = json.loads((folder / "update.json").read_text(encoding="utf-8"))
    require(info["schema"] == 1 and info["packageName"] == "sg.safelease.presentation", "Unexpected schema or app")
    version = info["versionName"]
    require(re.fullmatch(r"\d+\.\d+\.\d+", version), "Invalid version")
    apk = folder / f"SafeLease-SG-{version}.apk"
    require(info["downloadUrl"] == f"https://quietime.github.io/safelease-releases/app/{apk.name}", "Download URL mismatch")
    require(f'href="app/{apk.name}"' in (root / "index.html").read_text(encoding="utf-8"), "Landing page mismatch")
    require(apk.stat().st_size == info["size"] > 0, "Unexpected APK size")
    digest = hashlib.sha256(apk.read_bytes()).hexdigest()
    require(info["sha256"] == digest, "Manifest checksum mismatch")
    require([digest, apk.name] in [row.split() for row in (folder / "SHA256SUMS.txt").read_text().splitlines()], "Checksum file mismatch")
    if android:
        tools = Path(os.environ["ANDROID_HOME"]) / "build-tools" / os.getenv("BUILD_TOOLS_VERSION", "36.0.0")
        metadata = subprocess.check_output([tools / "aapt", "dump", "badging", apk], text=True)
        require(metadata.startswith(f"package: name='{info['packageName']}' versionCode='{info['versionCode']}' versionName='{version}' "), "APK metadata mismatch")
        require(f"sdkVersion:'{info['minSdk']}'" in metadata.splitlines(), "Unexpected minimum SDK")
        signers = subprocess.check_output([tools / "apksigner", "verify", "--print-certs", apk], text=True)
        require(re.findall(r"Signer #\d+ certificate SHA-256 digest: (\w+)", signers) == [SIGNER], "Unexpected signing certificate")
    print(f"OK  {apk.name}  {digest}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--android", action="store_true")
    verify(ROOT, parser.parse_args().android)
