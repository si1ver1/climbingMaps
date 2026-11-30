#!/usr/bin/env python3
"""
Convert a photogrammetry export zip (containing an .obj mesh and texture image)
into a compact, web-ready binary glTF 2.0 (.glb) with a resized WebP texture.

Usage:
  python scripts/obj_zip_to_glb.py <input.zip> <output.glb> [--max-tex 2048] [--quality 85] [--rotate-x 0] [--rotate-y 0]
"""

from __future__ import annotations

import argparse
import array
import io
import json
import math
import struct
import zipfile
from pathlib import Path
from PIL import Image


def pad4(buf: bytes, pad_byte: bytes = b"\x00") -> bytes:
    rem = len(buf) % 4
    return buf if rem == 0 else buf + pad_byte * (4 - rem)


def convert_zip_to_glb(
    zip_path: Path,
    out_path: Path,
    max_tex: int = 2048,
    webp_quality: int = 85,
    rotate_x_deg: float = 0.0,
    rotate_y_deg: float = 0.0,
) -> None:
    with zipfile.ZipFile(zip_path, "r") as zf:
        names = zf.namelist()
        obj_name = next((n for n in names if n.lower().endswith(".obj")), None)
        if not obj_name:
            raise RuntimeError(f"No .obj file found inside {zip_path}")

        img_name = next(
            (
                n
                for n in names
                if n.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))
            ),
            None,
        )
        obj_bytes = zf.read(obj_name)
        img_bytes = zf.read(img_name) if img_name else None

    raw_pos: list[float] = []
    raw_uv: list[float] = []
    raw_nrm: list[float] = []

    vert_map: dict[tuple[int, int, int], int] = {}
    out_pos = array.array("f")
    out_nrm = array.array("f")
    out_uv = array.array("f")
    out_idx = array.array("I")

    min_p = [float("inf"), float("inf"), float("inf")]
    max_p = [float("-inf"), float("-inf"), float("-inf")]

    has_normals = False
    has_uvs = False

    def resolve_idx(val: int, count: int) -> int:
        return val - 1 if val > 0 else count + val

    lines = obj_bytes.decode("utf-8", errors="ignore").splitlines()
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("v "):
            parts = line.split()
            if len(parts) >= 4:
                x, y, z = float(parts[1]), float(parts[2]), float(parts[3])
                raw_pos.extend((x, y, z))
        elif line.startswith("vt "):
            parts = line.split()
            if len(parts) >= 3:
                u, v = float(parts[1]), 1.0 - float(parts[2])
                raw_uv.extend((u, v))
                has_uvs = True
        elif line.startswith("vn "):
            parts = line.split()
            if len(parts) >= 4:
                nx, ny, nz = float(parts[1]), float(parts[2]), float(parts[3])
                raw_nrm.extend((nx, ny, nz))
                has_normals = True
        elif line.startswith("f "):
            parts = line.split()[1:]
            if len(parts) < 3:
                continue

            v_cnt = len(raw_pos) // 3
            t_cnt = len(raw_uv) // 2
            n_cnt = len(raw_nrm) // 3
            face_indices: list[int] = []

            for tok in parts:
                comps = tok.split("/")
                vi = resolve_idx(int(comps[0]), v_cnt)
                ti = (
                    resolve_idx(int(comps[1]), t_cnt)
                    if len(comps) > 1 and comps[1]
                    else -1
                )
                ni = (
                    resolve_idx(int(comps[2]), n_cnt)
                    if len(comps) > 2 and comps[2]
                    else -1
                )
                key = (vi, ti, ni)
                idx = vert_map.get(key)
                if idx is None:
                    idx = len(vert_map)
                    vert_map[key] = idx
                    px = raw_pos[vi * 3]
                    py = raw_pos[vi * 3 + 1]
                    pz = raw_pos[vi * 3 + 2]
                    out_pos.extend((px, py, pz))
                    if px < min_p[0]: min_p[0] = px
                    if py < min_p[1]: min_p[1] = py
                    if pz < min_p[2]: min_p[2] = pz
                    if px > max_p[0]: max_p[0] = px
                    if py > max_p[1]: max_p[1] = py
                    if pz > max_p[2]: max_p[2] = pz

                    if ti >= 0:
                        out_uv.extend((raw_uv[ti * 2], raw_uv[ti * 2 + 1]))
                    elif has_uvs:
                        out_uv.extend((0.0, 0.0))

                    if ni >= 0:
                        out_nrm.extend(
                            (raw_nrm[ni * 3], raw_nrm[ni * 3 + 1], raw_nrm[ni * 3 + 2])
                        )
                    else:
                        out_nrm.extend((0.0, 0.0, 0.0))

                face_indices.append(idx)

            for k in range(1, len(face_indices) - 1):
                out_idx.extend((face_indices[0], face_indices[k], face_indices[k + 1]))

    vert_count = len(out_pos) // 3
    tri_count = len(out_idx) // 3
    if vert_count == 0 or tri_count == 0:
        raise RuntimeError(f"Empty mesh in {obj_name}")

    # Compute smooth vertex normals if OBJ lacked vn entries
    if not has_normals or len(raw_nrm) == 0:
        for t in range(0, len(out_idx), 3):
            i0, i1, i2 = out_idx[t], out_idx[t + 1], out_idx[t + 2]
            ax = out_pos[i1 * 3] - out_pos[i0 * 3]
            ay = out_pos[i1 * 3 + 1] - out_pos[i0 * 3 + 1]
            az = out_pos[i1 * 3 + 2] - out_pos[i0 * 3 + 2]
            bx = out_pos[i2 * 3] - out_pos[i0 * 3]
            by = out_pos[i2 * 3 + 1] - out_pos[i0 * 3 + 1]
            bz = out_pos[i2 * 3 + 2] - out_pos[i0 * 3 + 2]
            nx = ay * bz - az * by
            ny = az * bx - ax * bz
            nz = ax * by - ay * bx
            for idx in (i0, i1, i2):
                out_nrm[idx * 3] += nx
                out_nrm[idx * 3 + 1] += ny
                out_nrm[idx * 3 + 2] += nz

        for i in range(vert_count):
            nx, ny, nz = out_nrm[i * 3], out_nrm[i * 3 + 1], out_nrm[i * 3 + 2]
            ln = math.sqrt(nx * nx + ny * ny + nz * nz)
            if ln > 1e-12:
                out_nrm[i * 3] = nx / ln
                out_nrm[i * 3 + 1] = ny / ln
                out_nrm[i * 3 + 2] = nz / ln
            else:
                out_nrm[i * 3 + 1] = 1.0

    # Optional Euler rotation (X then Y) for re-orienting Z-up / sideways scans
    if rotate_x_deg != 0.0 or rotate_y_deg != 0.0:
        rx = math.radians(rotate_x_deg)
        ry = math.radians(rotate_y_deg)
        cx, sx = math.cos(rx), math.sin(rx)
        cy, sy = math.cos(ry), math.sin(ry)

        def rot_vec(x: float, y: float, z: float) -> tuple[float, float, float]:
            if rotate_x_deg != 0.0:
                y, z = y * cx - z * sx, y * sx + z * cx
            if rotate_y_deg != 0.0:
                x, z = x * cy + z * sy, -x * sy + z * cy
            return x, y, z

        min_p = [float("inf"), float("inf"), float("inf")]
        max_p = [float("-inf"), float("-inf"), float("-inf")]
        for i in range(vert_count):
            b = i * 3
            px, py, pz = rot_vec(out_pos[b], out_pos[b + 1], out_pos[b + 2])
            out_pos[b], out_pos[b + 1], out_pos[b + 2] = px, py, pz
            if px < min_p[0]: min_p[0] = px
            if py < min_p[1]: min_p[1] = py
            if pz < min_p[2]: min_p[2] = pz
            if px > max_p[0]: max_p[0] = px
            if py > max_p[1]: max_p[1] = py
            if pz > max_p[2]: max_p[2] = pz

            nx, ny, nz = rot_vec(out_nrm[b], out_nrm[b + 1], out_nrm[b + 2])
            out_nrm[b], out_nrm[b + 1], out_nrm[b + 2] = nx, ny, nz

    # Prepare WebP texture
    webp_bytes = b""
    tex_size = (0, 0)
    if img_bytes:
        with Image.open(io.BytesIO(img_bytes)) as im:
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGB")
            w, h = im.size
            scale = min(1.0, max_tex / max(w, h))
            if scale < 1.0:
                im = im.resize(
                    (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
                    Image.Resampling.LANCZOS,
                )
            tex_size = im.size
            bio = io.BytesIO()
            im.save(bio, format="WEBP", quality=webp_quality, method=6)
            webp_bytes = bio.getvalue()

    # Assemble binary buffer
    bin_parts: list[bytes] = []
    buffer_views: list[dict] = []
    accessors: list[dict] = []

    def push_view(raw: bytes, target: int | None = None) -> int:
        offset = sum(len(p) for p in bin_parts)
        aligned = pad4(raw, b"\x00")
        bin_parts.append(aligned)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        buffer_views.append(bv)
        return len(buffer_views) - 1

    # Indices (SCALAR)
    idx_bytes = out_idx.tobytes()
    bv_idx = push_view(idx_bytes, 34963)
    acc_idx = len(accessors)
    accessors.append(
        {
            "bufferView": bv_idx,
            "componentType": 5125,  # UNSIGNED_INT
            "count": len(out_idx),
            "type": "SCALAR",
        }
    )

    # POSITION
    bv_pos = push_view(out_pos.tobytes(), 34962)
    acc_pos = len(accessors)
    accessors.append(
        {
            "bufferView": bv_pos,
            "componentType": 5126,
            "count": vert_count,
            "type": "VEC3",
            "min": [round(v, 6) for v in min_p],
            "max": [round(v, 6) for v in max_p],
        }
    )

    # NORMAL
    bv_nrm = push_view(out_nrm.tobytes(), 34962)
    acc_nrm = len(accessors)
    accessors.append(
        {
            "bufferView": bv_nrm,
            "componentType": 5126,
            "count": vert_count,
            "type": "VEC3",
        }
    )

    attributes: dict[str, int] = {
        "POSITION": acc_pos,
        "NORMAL": acc_nrm,
    }

    if has_uvs and len(out_uv) == vert_count * 2:
        bv_uv = push_view(out_uv.tobytes(), 34962)
        acc_uv = len(accessors)
        accessors.append(
            {
                "bufferView": bv_uv,
                "componentType": 5126,
                "count": vert_count,
                "type": "VEC2",
            }
        )
        attributes["TEXCOORD_0"] = acc_uv

    gltf: dict = {
        "asset": {"version": "2.0", "generator": "woodson-obj-zip-to-glb"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": out_path.stem}],
        "meshes": [
            {
                "name": out_path.stem,
                "primitives": [
                    {
                        "attributes": attributes,
                        "indices": acc_idx,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [
            {
                "name": "PhotogrammetryRock",
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "metallicFactor": 0.0,
                    "roughnessFactor": 0.92,
                },
            }
        ],
        "buffers": [{"byteLength": 0}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }

    if webp_bytes:
        bv_img = push_view(webp_bytes)
        gltf["images"] = [{"bufferView": bv_img, "mimeType": "image/webp"}]
        gltf["samplers"] = [
            {"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}
        ]
        gltf["textures"] = [{"sampler": 0, "source": 0}]
        gltf["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"] = {"index": 0}
        gltf["extensionsUsed"] = ["EXT_texture_webp"]

    bin_blob = b"".join(bin_parts)
    gltf["buffers"][0]["byteLength"] = len(bin_blob)

    json_bytes = pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_blob), 0x004E4942))
        f.write(bin_blob)

    out_mb = out_path.stat().st_size / (1024 * 1024)
    print(f"Converted {zip_path.name} -> {out_path}")
    print(f"  Vertices: {vert_count:,} | Triangles: {tri_count:,}")
    print(f"  Texture:  {tex_size[0]}x{tex_size[1]} WebP ({len(webp_bytes)/(1024*1024):.2f} MB)")
    print(f"  Output:   {out_mb:.2f} MB")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("input_zip", type=Path)
    parser.add_argument("output_glb", type=Path)
    parser.add_argument("--max-tex", type=int, default=2048)
    parser.add_argument("--quality", type=int, default=85)
    parser.add_argument("--rotate-x", type=float, default=0.0)
    parser.add_argument("--rotate-y", type=float, default=0.0)
    args = parser.parse_args()
    convert_zip_to_glb(
        args.input_zip,
        args.output_glb,
        args.max_tex,
        args.quality,
        args.rotate_x,
        args.rotate_y,
    )


if __name__ == "__main__":
    main()
