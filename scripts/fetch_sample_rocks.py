#!/usr/bin/env python3
"""
Download 3 real CC0 2K photogrammetry boulder models from Poly Haven
into public/models/<asset_id>/ for the Mount Woodson 3D Rock Viewer.
"""

from __future__ import annotations

import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "public" / "models"

ASSETS = [
    "namaqualand_boulder_02",
    "boulder_01",
    "namaqualand_boulder_05",
]

HEADERS = {"User-Agent": "MountWoodson3DAtlas/1.0"}


def download_file(url: str, dest: Path, expected_size: int | None = None) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and expected_size and dest.stat().st_size == expected_size:
        print(f"  [skip] {dest.relative_to(ROOT)} ({expected_size:,} bytes)")
        return
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    dest.write_bytes(data)
    print(f"  [ok]   {dest.relative_to(ROOT)} ({len(data):,} bytes)")


def main() -> None:
    for asset_id in ASSETS:
        print(f"\n[PolyHaven] Fetching {asset_id} (2k glTF)...")
        api_url = f"https://api.polyhaven.com/files/{asset_id}"
        req = urllib.request.Request(api_url, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=20) as resp:
            meta = json.loads(resp.read())

        gltf_entry = meta["gltf"]["2k"]["gltf"]
        main_url = gltf_entry["url"]
        main_name = main_url.split("/")[-1]
        asset_dir = MODELS_DIR / asset_id

        download_file(main_url, asset_dir / main_name, gltf_entry.get("size"))

        for rel_path, info in gltf_entry.get("include", {}).items():
            # Prevent path traversal
            clean_rel = Path(rel_path)
            if clean_rel.is_absolute() or ".." in clean_rel.parts:
                continue
            download_file(info["url"], asset_dir / clean_rel, info.get("size"))

    print("\nAll 3 CC0 2K photogrammetry rock models ready.")


if __name__ == "__main__":
    main()
