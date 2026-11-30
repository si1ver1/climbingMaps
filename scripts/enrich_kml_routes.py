#!/usr/bin/env python3
"""
Mine multi-route boulder descriptions and embedded GPS coordinates from
scripts/raw/google_mymap.kml to:
1. Upgrade shared/area-anchor route coordinates to exact boulder GPS pins
   (strictly within 350 m of the route's area anchor).
2. Fill missing route beta descriptions.
3. Extract genuinely named sub-climbs buried in boulder descriptions and add
   any missing ones to their nearest Mount Woodson climbing area.
"""

from __future__ import annotations

import html
import json
import math
import re
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
KML_FILE = ROOT / "scripts" / "raw" / "google_mymap.kml"
DATA_FILE = ROOT / "src" / "data" / "woodson.json"

LAT_MIN, LAT_MAX = 32.97, 33.04
LNG_MIN, LNG_MAX = -117.02, -116.93

GENERIC_SUB_NAMES = {
    "sitstart",
    "sit start",
    "stand start",
    "direct start",
    "low start",
    "wide crack",
    "hand crack",
    "handcrack",
    "finger crack",
    "thin crack",
    "crack",
    "face",
    "dihedral",
    "corner",
    "flake",
    "dyno",
    "crimps",
    "crimp",
    "center",
    "slab",
    "mantle",
    "left side",
    "right side",
    "arete",
    "traverse",
    "problem",
    "variation",
    "project",
    "offwidth",
    "chimney",
    "overhang",
    "sloper",
    "unknown",
}


def in_bounds(lat: float, lng: float) -> bool:
    return (
        not math.isnan(lat)
        and not math.isnan(lng)
        and LAT_MIN <= lat <= LAT_MAX
        and LNG_MIN <= lng <= LNG_MAX
    )


def dist_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371000.0 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or "item"


def norm_strict(text: str) -> str:
    s = html.unescape(text).lower()
    s = re.sub(r"\([^)]*\)", " ", s)
    s = s.replace("'", "").replace("’", "").replace("`", "")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(s.split())


def clean_html_lines(raw: str) -> list[str]:
    if not raw:
        return []
    txt = re.sub(r"<br\s*/?>", "\n", raw, flags=re.I)
    txt = re.sub(r"</p\s*>", "\n", txt, flags=re.I)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = html.unescape(txt)
    lines = [" ".join(line.split()) for line in txt.splitlines()]
    return [l for l in lines if l]


def parse_embedded_gps(text: str) -> tuple[float, float] | None:
    """Parse full DMS, shorthand DMS (00'22.64\" 57'39.74\"), or DDM GPS= strings."""
    m = re.search(r"GPS\s*=\s*([^\n\)]+)", text, re.I)
    if not m:
        return None
    raw = m.group(1).strip()

    # 1. Full DMS: N33°00'22.96" W116°57'36.76"
    dms_full = re.search(
        r"N?\s*3([23])[°º]\s*(\d{1,2})['’′]\s*(\d{1,2}(?:\.\d+)?)[\"”″]?\s+"
        r"W?\s*11([67])[°º]\s*(\d{1,2})['’′]\s*(\d{1,2}(?:\.\d+)?)[\"”″]?",
        raw,
        re.I,
    )
    if dms_full:
        lat = (30 + int(dms_full.group(1))) + int(dms_full.group(2)) / 60.0 + float(dms_full.group(3)) / 3600.0
        lng = -((110 + int(dms_full.group(4))) + int(dms_full.group(5)) / 60.0 + float(dms_full.group(6)) / 3600.0)
        if in_bounds(lat, lng):
            return round(lat, 6), round(lng, 6)

    # 2. Shorthand DMS: 00'22.64" 57'39.74" (Woodson is 33°N 116°W)
    dms_short = re.search(
        r"(\d{2})['’′]\s*(\d{1,2}(?:\.\d+)?)[\"”″]?\s+"
        r"(\d{2})['’′]\s*(\d{1,2}(?:\.\d+)?)[\"”″]?",
        raw,
    )
    if dms_short:
        lat = 33.0 + int(dms_short.group(1)) / 60.0 + float(dms_short.group(2)) / 3600.0
        lng = -(116.0 + int(dms_short.group(3)) / 60.0 + float(dms_short.group(4)) / 3600.0)
        if in_bounds(lat, lng):
            return round(lat, 6), round(lng, 6)

    # 3. DDM: N33°00.533' W116°58.xxx'
    ddm = re.search(
        r"N?\s*3([23])[°º]\s*(\d{1,2}\.\d+)['’′]?\s+"
        r"W?\s*11([67])[°º]\s*(\d{1,2}\.\d+)['’′]?",
        raw,
        re.I,
    )
    if ddm:
        lat = (30 + int(ddm.group(1))) + float(ddm.group(2)) / 60.0
        lng = -((110 + int(ddm.group(3))) + float(ddm.group(4)) / 60.0)
        if in_bounds(lat, lng):
            return round(lat, 6), round(lng, 6)

    return None


def parse_grade_sort(grade: str) -> float:
    if not grade:
        return 0.0
    g = grade.strip().upper()
    if "V-EASY" in g or g == "VB":
        return 100.0
    v_match = re.search(r"\bV(\d+)(?:\s*[-/]\s*(\d+))?(\+|-)?", g)
    if v_match:
        v1 = float(v_match.group(1))
        v2 = float(v_match.group(2)) if v_match.group(2) else v1
        avg = (v1 + v2) / 2.0
        if v_match.group(3) == "+":
            avg += 0.25
        elif v_match.group(3) == "-":
            avg -= 0.25
        return 100.0 + avg
    yds_match = re.search(r"\b5\.(\d+)([A-D+-]{0,4})", g)
    if yds_match:
        num = int(yds_match.group(1))
        sub = yds_match.group(2)
        sub_val = 0.0
        if "A" in sub:
            sub_val = 0.1
        elif "B" in sub:
            sub_val = 0.3
        elif "C" in sub:
            sub_val = 0.6
        elif "D" in sub:
            sub_val = 0.85
        elif "+" in sub:
            sub_val = 0.7
        elif "-" in sub:
            sub_val = 0.2
        return 200.0 + num + sub_val
    aid_match = re.search(r"\b[AC](\d+)(\+|-)?", g)
    if aid_match:
        return 300.0 + float(aid_match.group(1))
    return 50.0


def extract_subclimbs(lines: list[str]) -> list[dict[str, Any]]:
    """Extract named climbs from lines like 'V11 Rain Dance- grainy dirty...'"""
    results: list[dict[str, Any]] = []
    line_re = re.compile(
        r"^(?:\d{1,3}\s+)?"
        r"(?P<grade>(?:5?\.\d+(?:[a-d/+-]+)?|V\d+(?:-\d+)?[+-]?|A\d+[+-]?)(?:/(?:V\d+|5\.\d+)[a-z+-]*)?)"
        r"(?:otd)?\s*"
        r"(?P<stars>\*{0,4})\s*"
        r"(?P<name>[A-Z][A-Za-z0-9'’\s&/]{2,40}?)\s*[-–]\s*(?P<desc>.+)$",
        re.I,
    )

    for line in lines:
        if "GPS=" in line:
            continue
        m = line_re.match(line)
        if not m:
            continue
        raw_grade = m.group("grade").strip()
        if raw_grade.startswith("."):
            raw_grade = "5" + raw_grade
        if "/" in raw_grade and raw_grade.lower().startswith("5."):
            raw_grade = raw_grade.split("/")[0]
        if raw_grade.lower().startswith("v"):
            raw_grade = raw_grade.upper()

        name = " ".join(m.group("name").split()).strip(" -–:,.")
        low = name.lower()
        if len(name) < 3 or low in GENERIC_SUB_NAMES:
            continue
        # Skip descriptive fragments that start with generic position words
        if re.match(r"^(?:left|right|center|middle|far|small|tall|short|steep|easy|hard|direct)\s+(?:side|face|crack|start|arete|corner|slab)\b", low):
            continue

        desc = m.group("desc").strip()
        stars = float(len(m.group("stars") or ""))
        combined_low = f"{name} {desc}".lower()

        types: list[str] = []
        if raw_grade.upper().startswith("V") or "boulder" in combined_low:
            types.append("Boulder")
        if any(w in combined_low for w in ("crack", "handcrack", "fist", "gear", "trad", "chimney", "offwidth")):
            types.append("Trad")
        if any(w in combined_low for w in ("tr", "2bolt", "bolt anchor", "top-rope", "rappel")):
            types.append("TR")
        if "lead bolt" in combined_low or "sport" in combined_low:
            types.append("Sport")
        if raw_grade.upper().startswith("A"):
            types.append("Aid")
        if not types:
            types = ["Boulder"] if raw_grade.upper().startswith("V") else ["TR"]

        results.append(
            {
                "name": name,
                "grade": raw_grade,
                "stars": min(4.0, stars),
                "types": types,
                "description": f"{raw_grade} — {desc}"[:420],
            }
        )
    return results


def main() -> None:
    d = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    areas: list[dict[str, Any]] = d["areas"]
    routes: list[dict[str, Any]] = d["routes"]
    area_by_id = {a["id"]: a for a in areas}

    def count_unique_gps(route_list: list[dict[str, Any]]) -> tuple[int, int]:
        counts = Counter((round(r["lat"], 5), round(r["lng"], 5)) for r in route_list)
        uniq = 0
        anchor_only = 0
        for r in route_list:
            a = area_by_id.get(r["areaId"])
            if a and abs(r["lat"] - a["lat"]) < 0.00002 and abs(r["lng"] - a["lng"]) < 0.00002:
                anchor_only += 1
            elif counts[(round(r["lat"], 5), round(r["lng"], 5))] == 1:
                uniq += 1
        return uniq, anchor_only

    before_uniq, before_anchor = count_unique_gps(routes)

    root = ET.parse(KML_FILE).getroot()
    ns = root.tag.split("}")[0] + "}" if root.tag.startswith("{") else ""

    boulders: list[dict[str, Any]] = []
    for pm in root.findall(f".//{ns}Placemark"):
        nm = (pm.find(f"{ns}name").text or "").strip() if pm.find(f"{ns}name") is not None else ""
        ds = (pm.find(f"{ns}description").text or "") if pm.find(f"{ns}description") is not None else ""
        pt = pm.find(f".//{ns}Point/{ns}coordinates")
        lat, lng = None, None
        if pt is not None and pt.text:
            parts = pt.text.strip().split(",")
            if len(parts) >= 2:
                cand_lng, cand_lat = float(parts[0]), float(parts[1])
                if in_bounds(cand_lat, cand_lng):
                    lat, lng = round(cand_lat, 6), round(cand_lng, 6)
        if lat is None:
            parsed_gps = parse_embedded_gps(ds)
            if parsed_gps:
                lat, lng = parsed_gps
        if lat is None or lng is None:
            continue

        lines = clean_html_lines(ds)
        plain_text = "\n".join(lines)
        boulders.append(
            {
                "name": nm,
                "lat": lat,
                "lng": lng,
                "plain": plain_text,
                "normPlain": norm_strict(plain_text),
                "subClimbs": extract_subclimbs(lines),
            }
        )

    # Index existing route coords to detect shared pins
    coord_counts = Counter((round(r["lat"], 5), round(r["lng"], 5)) for r in routes)
    existing_keys = {f"{r['areaId']}::{norm_strict(r['name'])}" for r in routes}
    existing_all_norms = {norm_strict(r["name"]) for r in routes}

    upgraded_gps = 0
    enriched_desc = 0

    # 1. Upgrade existing routes that currently share a coordinate or sit on area anchor
    for r in routes:
        nr = norm_strict(r["name"])
        if len(nr) < 5:
            continue
        area = area_by_id.get(r["areaId"])
        if not area:
            continue

        is_shared = coord_counts[(round(r["lat"], 5), round(r["lng"], 5))] > 1
        is_anchor = abs(r["lat"] - area["lat"]) < 0.00002 and abs(r["lng"] - area["lng"]) < 0.00002

        for b in boulders:
            # Check strict name match in subClimbs or boulder description
            sub_match = next((sc for sc in b["subClimbs"] if norm_strict(sc["name"]) == nr), None)
            in_desc = sub_match is not None or f" {nr} " in f" {b['normPlain']} "
            if not in_desc:
                continue

            # Guard: boulder must be within 350 m of route's area anchor
            if dist_m(area["lat"], area["lng"], b["lat"], b["lng"]) > 350:
                continue

            if (is_shared or is_anchor) and dist_m(r["lat"], r["lng"], b["lat"], b["lng"]) > 5:
                r["lat"] = b["lat"]
                r["lng"] = b["lng"]
                r["hasExactGps"] = True
                upgraded_gps += 1

            if not r["description"]:
                r["description"] = (sub_match["description"] if sub_match else b["plain"])[:450]
                enriched_desc += 1
            break

    # 2. Add newly discovered named sub-climbs from multi-route boulder descriptions
    added_subclimbs = 0
    for b_idx, b in enumerate(boulders):
        if not b["subClimbs"]:
            continue
        nearest_a = min(areas, key=lambda ca: dist_m(b["lat"], b["lng"], ca["lat"], ca["lng"]))
        for s_idx, sc in enumerate(b["subClimbs"]):
            nk = norm_strict(sc["name"])
            if not nk or nk in existing_all_norms:
                continue
            dedup_key = f"{nearest_a['id']}::{nk}"
            if dedup_key in existing_keys:
                continue
            existing_keys.add(dedup_key)
            existing_all_norms.add(nk)

            routes.append(
                {
                    "id": f"kml-sub-{nearest_a['id']}-{slugify(sc['name'])}-{b_idx}-{s_idx}",
                    "name": sc["name"],
                    "areaId": nearest_a["id"],
                    "areaName": nearest_a["name"],
                    "subArea": b["name"] or nearest_a["name"],
                    "types": sc["types"],
                    "grade": sc["grade"],
                    "gradeSort": parse_grade_sort(sc["grade"]),
                    "stars": sc["stars"],
                    "pitches": 1,
                    "lengthFt": None,
                    "lat": b["lat"],
                    "lng": b["lng"],
                    "hasExactGps": True,
                    "description": sc["description"],
                    "imageUrl": None,
                    "mpUrl": nearest_a["mpUrl"],
                }
            )
            added_subclimbs += 1

    # 2b. Reassign exact-GPS routes sitting directly on a closer specific area
    # (e.g. Elephant's Face & Elephant's Trunk grouped under Masters of the Universe)
    reassigned_area = 0
    for r in routes:
        if not r.get("hasExactGps"):
            continue
        cur_area = area_by_id.get(r["areaId"])
        if not cur_area:
            continue
        d_cur = dist_m(cur_area["lat"], cur_area["lng"], r["lat"], r["lng"])
        if d_cur < 100.0:
            continue
        best_area = min(areas, key=lambda ca: dist_m(ca["lat"], ca["lng"], r["lat"], r["lng"]))
        d_best = dist_m(best_area["lat"], best_area["lng"], r["lat"], r["lng"])
        if best_area["id"] != r["areaId"] and d_best <= 36.0:
            if r.get("subArea") == cur_area["name"]:
                r["subArea"] = best_area["name"]
            r["areaId"] = best_area["id"]
            r["areaName"] = best_area["name"]
            reassigned_area += 1

    # Polish Elephant Boulder metadata
    for r in routes:
        if r["id"] == "kml-elephant-boulder-face-201" and r["name"].lower() == "face":
            r["name"] = "5.6 Face"
        elif r["id"] in (
            "mp-masters-of-the-universe-elephant-s-face-81",
            "mp-masters-of-the-universe-elephant-s-trunk-82",
        ):
            for t in ("Boulder", "TR"):
                if t not in r["types"]:
                    r["types"].append(t)

    eb = area_by_id.get("elephant-boulder")
    if eb and eb.get("description") == "Granite climbing sector on Mount Woodson (Elephant Boulder).":
        eb["description"] = (
            "Granite boulder just off the road near the Water Tank. "
            "Features Elephant's Trunk hand crack (5.10a / V0, plus V1 sit start), "
            "Elephant's Face to the left (5.10a / V0), a 5.6 featured face, and a 5.4 slabby downclimb."
        )

    # 2c. Data Hygiene: remove trail-intersection waypoints, deduplicate apostrophe variants,
    # fix known ungraded slab entry, and clean lowercase titles.
    removed_intersections = 0
    cleaned_routes: list[dict[str, Any]] = []
    for r in routes:
        if r["name"].strip().lower().startswith("intersection of "):
            removed_intersections += 1
            continue
        cleaned_routes.append(r)
    routes = cleaned_routes

    # Merge exact-norm duplicate route names within the same area (prefer mp-* over kml-*)
    merged_dups = 0
    grouped_area_norm: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for r in routes:
        norm_alnum = re.sub(r"[^a-z0-9]+", "", r["name"].lower())
        grouped_area_norm.setdefault((r["areaId"], norm_alnum), []).append(r)

    drop_ids: set[str] = set()
    for (aid, norm_alnum), group in grouped_area_norm.items():
        if len(group) < 2 or len(norm_alnum) < 4 or norm_alnum in ("unknown", "unnamed"):
            continue
        primary = next((g for g in group if g["id"].startswith("mp-")), group[0])
        for other in group:
            if other["id"] == primary["id"]:
                continue
            if not primary.get("hasExactGps") and other.get("hasExactGps"):
                primary["lat"] = other["lat"]
                primary["lng"] = other["lng"]
                primary["hasExactGps"] = True
            if not primary.get("imageUrl") and other.get("imageUrl"):
                primary["imageUrl"] = other["imageUrl"]
            if len(other.get("description", "")) > len(primary.get("description", "")):
                primary["description"] = other["description"]
            for t in other.get("types", []):
                if t not in primary["types"]:
                    primary["types"].append(t)
            if other.get("stars", 0) > primary.get("stars", 0):
                primary["stars"] = other["stars"]
            drop_ids.add(other["id"])
            merged_dups += 1

    routes = [r for r in routes if r["id"] not in drop_ids]

    keep_upper = {"FA", "OW", "NW", "SW", "NE", "SE", "TR", "N", "S", "E", "W", "L", "R"}
    small_words = {"of", "to", "in", "on", "at", "the", "a", "an", "and", "or", "with", "for", "from"}
    fixed_titles = 0
    for r in routes:
        if r["id"] == "kml-the-yoav-cracks-slab-5-4-399":
            r["name"] = "Slab (5.4)"
            r["grade"] = "5.4"
            r["gradeSort"] = parse_grade_sort("5.4")
            fixed_titles += 1
            continue
        name = r["name"].strip()
        if name and name[0].islower():
            tokens = name.split(" ")
            out_tokens = []
            for idx, tok in enumerate(tokens):
                upper = tok.upper()
                if upper in keep_upper or re.match(r"^V\d", upper) or re.match(r"^\d", tok):
                    out_tokens.append(upper if upper in keep_upper or re.match(r"^V\d", upper) else tok)
                elif idx > 0 and tok.lower() in small_words:
                    out_tokens.append(tok.lower())
                else:
                    # Handle slash-joined parts like "offwidth/chimney"
                    out_tokens.append(
                        "/".join(p[:1].upper() + p[1:] if p else p for p in tok.split("/"))
                    )
            r["name"] = " ".join(out_tokens)
            fixed_titles += 1

    # 3. Recompute area summaries & validate
    by_area: dict[str, list[dict[str, Any]]] = {}
    for r in routes:
        assert in_bounds(r["lat"], r["lng"]), f"Out of bounds: {r}"
        by_area.setdefault(r["areaId"], []).append(r)

    empty_areas: list[str] = []
    for a in areas:
        rs = by_area.get(a["id"], [])
        if len(rs) == 0:
            empty_areas.append(a["id"])
        a["routeCount"] = len(rs)
        ts = {"Boulder": 0, "Trad": 0, "TR": 0, "Sport": 0, "Aid": 0}
        v_grades, yds_grades = [], []
        for r in rs:
            for t in r["types"]:
                if t in ts:
                    ts[t] += 1
            gs = r["gradeSort"]
            if 100 <= gs < 200:
                v_grades.append((gs, r["grade"]))
            elif 200 <= gs < 300:
                yds_grades.append((gs, r["grade"]))
        parts = []
        if v_grades:
            v_grades.sort(key=lambda x: x[0])
            parts.append(v_grades[0][1] if v_grades[0][1] == v_grades[-1][1] else f"{v_grades[0][1]}–{v_grades[-1][1]}")
        if yds_grades:
            yds_grades.sort(key=lambda x: x[0])
            parts.append(yds_grades[0][1] if yds_grades[0][1] == yds_grades[-1][1] else f"{yds_grades[0][1]}–{yds_grades[-1][1]}")
        a["typesSummary"] = ts
        if parts:
            a["gradeRange"] = " / ".join(parts)

    routes.sort(key=lambda r: (-r["stars"], r["gradeSort"], r["name"]))
    d["meta"]["routeCount"] = len(routes)
    DATA_FILE.write_text(json.dumps(d, indent=2), encoding="utf-8")

    after_uniq, after_anchor = count_unique_gps(routes)
    print("=== KML Description Mining Report ===")
    print(f"Boulders scanned:    {len(boulders)}")
    print(f"Upgraded route GPS:  {upgraded_gps}")
    print(f"Filled descriptions: {enriched_desc}")
    print(f"New named subclimbs: {added_subclimbs}")
    print(f"Reassigned to closer area: {reassigned_area}")
    print(f"Removed intersections: {removed_intersections}")
    print(f"Merged duplicate routes: {merged_dups}")
    print(f"Title-cased routes:    {fixed_titles}")
    print(f"Empty areas:         {len(empty_areas)} {empty_areas}")
    print(f"Total routes:        {len(routes)}")
    print(f"Unique GPS routes:   {before_uniq} -> {after_uniq}")
    print(f"Area-anchor only:    {before_anchor} -> {after_anchor}")


if __name__ == "__main__":
    main()
