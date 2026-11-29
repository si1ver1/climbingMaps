#!/usr/bin/env python3
"""
Compile a clean, deduplicated Mount Woodson climbing dataset from:
1. Google My Map KML (exact boulder/route pins, area anchors, parking/trailhead POIs, trails)
2. Mountain Project (complete area & route hierarchy up to 260 pages)
3. theCrag (single probe; skipped immediately if gated/blocked)

Outputs normalized JSON to src/data/woodson.json.
"""

from __future__ import annotations

import datetime as dt
import html
import io
import json
import math
import re
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "scripts" / "raw"
OUT_FILE = ROOT / "src" / "data" / "woodson.json"

GOOGLE_MYMAP_KML_URL = (
    "https://www.google.com/maps/d/kml?mid=1XhAJwMQ7dB3ITxPJQumZfRp7OZjuz1E&forcekml=1"
)
MP_ROOT_URL = "https://www.mountainproject.com/area/105791148/mount-woodson"
THECRAG_URL = "https://www.thecrag.com/en/climbing/united-states/mount-woodson"

# Bounding box for Mount Woodson, CA
LAT_MIN, LAT_MAX = 32.97, 33.04
LNG_MIN, LNG_MAX = -117.02, -116.93

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/125.0.0.0 Safari/537.36"
)

FAKE_FOLDER_NAMES = {
    "woodson climbs",
    "mt woodson boulder gps",
    "areas",
    "other points of interest",
    "bottom of the hill",
    "the junctions",
    "over the top of the hill",
    "trails",
    "temp imports",
    "mount woodson",
    "routes",
    "climbs",
    "boulders",
    "waypoints",
    "pins",
    "placemarks",
}


def in_bounds(lat: float, lng: float) -> bool:
    return (
        not math.isnan(lat)
        and not math.isnan(lng)
        and LAT_MIN <= lat <= LAT_MAX
        and LNG_MIN <= lng <= LNG_MAX
    )


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or "item"


def clean_area_title(raw: str) -> str:
    if not raw:
        return ""
    s = html.unescape(raw)
    # Strip HTML comments (e.g., <!--EDIT-Climb\Lib\Models\Area-...-->) and tags first
    s = re.sub(r"<!--.*?-->", " ", s, flags=re.S)
    s = re.sub(r"<[^>]+>", " ", s)
    # Remove trailing category tags MP puts in hidden-md-down span
    s = re.sub(
        r"\s+(?:Rock\s+)?(?:Bouldering|Climbing|Trad|Sport|Top-?Rope)\s*$",
        "",
        " ".join(s.split()),
        flags=re.I,
    ).strip()
    s = re.sub(r"\barea$", "Area", s)
    return s


def norm_name(text: str) -> str:
    s = text.lower()
    s = re.sub(
        r"\b(area|boulder|boulders|wall|crag|rock|rocks|formation|vicinity|the|a|an)\b",
        " ",
        s,
    )
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(s.split())


def norm_route_name(text: str) -> str:
    s = text.lower()
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(s.split())


def extract_image_url(raw_html: str) -> str | None:
    if not raw_html:
        return None
    m = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', raw_html, re.I)
    if m:
        url = html.unescape(m.group(1).strip())
        if url.startswith("http"):
            return url
    return None


def clean_html_text(raw: str) -> str:
    if not raw:
        return ""
    text = re.sub(r"<br\s*/?>", "\n", raw, flags=re.IGNORECASE)
    text = re.sub(r"</p\s*>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    lines = [" ".join(line.split()) for line in text.splitlines()]
    return "\n".join(line for line in lines if line).strip()


def http_get(url: str, timeout: int = 20) -> tuple[int, bytes, str]:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = getattr(resp, "status", 200)
            content_type = resp.headers.get("Content-Type", "")
            data = resp.read()
            return status, data, content_type
    except urllib.error.HTTPError as e:
        return e.code, e.read() if e.fp else b"", ""


def is_bot_gated(status: int, body_text: str) -> bool:
    if status in (401, 403, 429, 503):
        return True
    lower = body_text[:4000].lower()
    markers = [
        "cf-browser-verification",
        "challenge-platform",
        "turnstile",
        "captcha",
        "g-recaptcha",
        "hcaptcha",
        "verify you are human",
        "just a moment...",
        "attention required! | cloudflare",
    ]
    return any(m in lower for m in markers)


def parse_grade_sort(grade: str) -> float:
    """Return numeric sort rank for V-grades, YDS 5.x, and Aid C/A grades."""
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
        if "A" in sub and "B" in sub:
            sub_val = 0.2
        elif "B" in sub and "C" in sub:
            sub_val = 0.45
        elif "C" in sub and "D" in sub:
            sub_val = 0.72
        elif "A" in sub:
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


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def fetch_and_parse_kml() -> dict[str, Any]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    kml_path = RAW_DIR / "google_mymap.kml"
    print(f"[KML] Fetching {GOOGLE_MYMAP_KML_URL}")
    status, data, _ = http_get(GOOGLE_MYMAP_KML_URL, timeout=30)
    if status != 200 or not data:
        if kml_path.exists():
            print(f"[KML] Fetch returned HTTP {status}; using cached {kml_path}")
            data = kml_path.read_bytes()
        else:
            raise RuntimeError(f"Failed to download Google My Map KML (HTTP {status})")
    else:
        if data[:2] == b"PK":
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                kml_names = [n for n in zf.namelist() if n.lower().endswith(".kml")]
                if not kml_names:
                    raise RuntimeError("KMZ archive did not contain a .kml file")
                data = zf.read(kml_names[0])
        kml_path.write_bytes(data)
        print(f"[KML] Saved {len(data):,} bytes to {kml_path}")

    root = ET.fromstring(data)
    ns = ""
    if root.tag.startswith("{"):
        ns = root.tag.split("}")[0] + "}"

    area_anchors: list[dict[str, Any]] = []
    poi_points: list[dict[str, Any]] = []
    climb_points: list[dict[str, Any]] = []
    trails: list[dict[str, Any]] = []

    def parse_coords_text(text: str) -> list[tuple[float, float]]:
        coords: list[tuple[float, float]] = []
        for token in text.strip().split():
            parts = token.split(",")
            if len(parts) >= 2:
                try:
                    lng = float(parts[0])
                    lat = float(parts[1])
                    coords.append((lat, lng))
                except ValueError:
                    continue
        return coords

    def walk_container(elem: ET.Element, folder_trail: list[str]) -> None:
        for child in elem:
            tag = child.tag.replace(ns, "")
            if tag in ("Document", "Folder"):
                name_el = child.find(f"{ns}name")
                fname = name_el.text.strip() if name_el is not None and name_el.text else ""
                next_trail = folder_trail + ([fname] if fname and tag == "Folder" else [])
                walk_container(child, next_trail)
            elif tag == "Placemark":
                name_el = child.find(f"{ns}name")
                desc_el = child.find(f"{ns}description")
                pname = name_el.text.strip() if name_el is not None and name_el.text else "Unnamed"
                raw_desc = desc_el.text if desc_el is not None and desc_el.text else ""
                pdesc = clean_html_text(raw_desc)
                image_url = extract_image_url(raw_desc)
                folder_name = folder_trail[-1] if folder_trail else "Mount Woodson"
                low_folder = folder_name.lower()
                low_name = pname.lower()

                pt_el = child.find(f".//{ns}Point/{ns}coordinates")
                if pt_el is not None and pt_el.text:
                    coords = parse_coords_text(pt_el.text)
                    if coords:
                        lat, lng = coords[0]
                        if not in_bounds(lat, lng):
                            continue
                        item = {
                            "name": pname,
                            "description": pdesc,
                            "imageUrl": image_url,
                            "folder": folder_name,
                            "lat": round(lat, 6),
                            "lng": round(lng, 6),
                        }
                        if low_folder == "areas":
                            area_anchors.append(item)
                        elif (
                            low_folder == "other points of interest"
                            or any(w in low_name for w in ("parking", "trailhead", "restroom", "gate"))
                        ):
                            poi_points.append(item)
                        else:
                            climb_points.append(item)

                for ls_el in child.findall(f".//{ns}LineString/{ns}coordinates"):
                    if ls_el.text:
                        coords = parse_coords_text(ls_el.text)
                        valid_coords = [
                            [round(lng, 6), round(lat, 6)]
                            for lat, lng in coords
                            if in_bounds(lat, lng)
                        ]
                        if len(valid_coords) >= 2:
                            trails.append(
                                {
                                    "id": slugify(pname),
                                    "name": pname,
                                    "category": "Main Road"
                                    if "road" in low_name or "fry" in low_name
                                    else folder_name,
                                    "coordinates": valid_coords,
                                }
                            )

    walk_container(root, [])
    print(
        f"[KML] Parsed {len(area_anchors)} area anchors, {len(poi_points)} POIs, "
        f"{len(climb_points)} climb pins, {len(trails)} trails"
    )
    return {
        "areaAnchors": area_anchors,
        "pois": poi_points,
        "climbs": climb_points,
        "trails": trails,
    }


def probe_thecrag() -> bool:
    print(f"[theCrag] Probing {THECRAG_URL}")
    status, data, _ = http_get(THECRAG_URL, timeout=15)
    text = data.decode("utf-8", errors="replace")
    if status != 200 or is_bot_gated(status, text):
        print(f"[theCrag] Blocked/gated (HTTP {status}); skipping without bypass.")
        return False
    print(f"[theCrag] Accessible (HTTP {status}, {len(text):,} chars)")
    return True


def parse_mp_area_page(url: str) -> dict[str, Any] | None:
    status, data, _ = http_get(url, timeout=20)
    text = data.decode("utf-8", errors="replace")
    if status != 200 or is_bot_gated(status, text):
        print(f"[MP] Blocked/gated at {url} (HTTP {status}); stopping MP fetch.")
        return None

    title_m = re.search(r"<h1[^>]*>(.*?)</h1>", text, re.S | re.I)
    title = clean_area_title(title_m.group(1)) if title_m else ""

    lat, lng = None, None
    gps_m = re.search(r"(-?\d{2}\.\d{3,7})\s*,\s*(-1\d{2}\.\d{3,7})", text)
    if gps_m:
        cand_lat = float(gps_m.group(1))
        cand_lng = float(gps_m.group(2))
        if in_bounds(cand_lat, cand_lng):
            lat, lng = round(cand_lat, 6), round(cand_lng, 6)

    desc = ""
    desc_m = re.search(r'<div[^>]*class="[^"]*fr-view[^"]*"[^>]*>(.*?)</div>', text, re.S | re.I)
    if desc_m:
        desc = clean_html_text(desc_m.group(1))[:650]

    sub_areas: list[dict[str, str]] = []
    seen_sub_urls: set[str] = set()
    for m in re.finditer(
        r'<div[^>]*class="[^"]*lef-nav-row[^"]*"[^>]*>.*?<a[^>]*href="(https://www\.mountainproject\.com/area/\d+/[^"]+)"[^>]*>(.*?)</a>',
        text,
        re.S | re.I,
    ):
        s_url = m.group(1).strip()
        s_name = clean_area_title(m.group(2))
        if s_url != url and s_url not in seen_sub_urls and s_name:
            seen_sub_urls.add(s_url)
            sub_areas.append({"name": s_name, "url": s_url})

    routes: list[dict[str, Any]] = []
    table_m = re.search(r'<table[^>]*id="left-nav-route-table"[^>]*>(.*?)</table>', text, re.S | re.I)
    if table_m:
        tbody = table_m.group(1)
        for row_m in re.finditer(r"<tr[^>]*>(.*?)</tr>", tbody, re.S | re.I):
            row_html = row_m.group(1)
            link_m = re.search(
                r'<a[^>]*href="(https://www\.mountainproject\.com/route/\d+/[^"]+)"[^>]*>(.*?)</a>',
                row_html,
                re.S | re.I,
            )
            if not link_m:
                continue
            r_url = link_m.group(1).strip()
            r_name = clean_html_text(link_m.group(2))

            stars = 0.0
            star_imgs = re.findall(r"star(?:Blue|Half|)\.svg", row_html, re.I)
            if star_imgs:
                for img in star_imgs:
                    stars += 0.5 if "half" in img.lower() else 1.0
            else:
                score_m = re.search(r'title="([^"]*Avg:\s*([0-9.]+))"', row_html, re.I)
                if score_m:
                    stars = round(float(score_m.group(2)) * 2) / 2.0

            grade = ""
            grade_m = re.search(
                r'<span[^>]*class="[^"]*rateYDS[^"]*"[^>]*>(.*?)</span>', row_html, re.S | re.I
            )
            if not grade_m:
                grade_m = re.search(
                    r'<span[^>]*class="[^"]*rateHueco[^"]*"[^>]*>(.*?)</span>', row_html, re.S | re.I
                )
            if grade_m:
                grade = clean_html_text(grade_m.group(1))
            row_txt = clean_html_text(row_html)
            if not grade:
                g_fb = re.search(
                    r"\b(5\.\d+[a-d/+-]*|V\d+(?:-\d+)?[+-]?|V-easy|VB)\b", row_txt, re.I
                )
                if g_fb:
                    grade = g_fb.group(1)

            types: list[str] = []
            for t_name, pat in [
                ("Boulder", r"\bBoulder\b"),
                ("Trad", r"\bTrad\b"),
                ("TR", r"\bTR\b"),
                ("Sport", r"\bSport\b"),
                ("Aid", r"\bAid\b"),
            ]:
                if re.search(pat, row_txt, re.I):
                    types.append(t_name)
            if not types:
                types = ["Boulder"] if grade.upper().startswith("V") else ["TR"]

            pitches = 1
            p_m = re.search(r"(\d+)\s*pitches?", row_txt, re.I)
            if p_m:
                pitches = int(p_m.group(1))

            length_ft = None
            len_m = re.search(r"(\d+)\s*ft", row_txt, re.I)
            if len_m:
                length_ft = int(len_m.group(1))

            routes.append(
                {
                    "name": r_name,
                    "url": r_url,
                    "grade": grade or "Unrated",
                    "types": types,
                    "stars": min(4.0, max(0.0, stars)),
                    "pitches": pitches,
                    "lengthFt": length_ft,
                }
            )

    return {
        "name": title,
        "url": url,
        "lat": lat,
        "lng": lng,
        "description": desc,
        "sub_areas": sub_areas,
        "routes": routes,
    }


def fetch_mountain_project() -> dict[str, Any]:
    print(f"[MP] Fetching complete Mount Woodson hierarchy from {MP_ROOT_URL}")
    root_info = parse_mp_area_page(MP_ROOT_URL)
    if root_info is None:
        return {"blocked": True, "areas": [], "routes": []}

    areas: list[dict[str, Any]] = []
    visited: set[str] = {MP_ROOT_URL}
    queue: list[tuple[str, str, int]] = [(s["url"], s["name"], 1) for s in root_info["sub_areas"]]

    all_routes: list[dict[str, Any]] = []
    for r in root_info["routes"]:
        r["areaName"] = "Mount Woodson Summit"
        r["subArea"] = "Mount Woodson Summit"
        r["areaUrl"] = MP_ROOT_URL
        all_routes.append(r)

    max_pages = 260
    fetched_count = 0

    while queue and fetched_count < max_pages:
        url, parent_main_area, depth = queue.pop(0)
        if url in visited:
            continue
        visited.add(url)
        fetched_count += 1
        time.sleep(0.2)

        info = parse_mp_area_page(url)
        if info is None:
            break

        page_name = info["name"] or parent_main_area
        main_area_name = page_name if depth == 1 else parent_main_area

        if depth == 1:
            areas.append(
                {
                    "name": main_area_name,
                    "url": url,
                    "lat": info["lat"],
                    "lng": info["lng"],
                    "description": info["description"],
                }
            )

        for r in info["routes"]:
            r["areaName"] = main_area_name
            r["subArea"] = page_name
            r["areaUrl"] = url
            r["areaLat"] = info["lat"]
            r["areaLng"] = info["lng"]
            all_routes.append(r)

        if depth < 3:
            for sub in info["sub_areas"]:
                if sub["url"] not in visited:
                    queue.append((sub["url"], main_area_name, depth + 1))

    print(
        f"[MP] Fetched {fetched_count} pages -> {len(areas)} main areas, {len(all_routes)} routes"
    )
    return {"blocked": False, "areas": areas, "routes": all_routes}


def parse_kml_climb(pt: dict[str, Any]) -> dict[str, Any]:
    """
    Parse KML placemark name/description:
    - Extracts shorthand YDS (.10a -> 5.10a, .9+ -> 5.9+, .8 -> 5.8) and V-grades (V2, V0-1, VB)
    - Extracts trailing/inline asterisk stars (*..**** -> 1.0..4.0)
    - Strips grade/star suffixes from cleanName
    """
    raw_name = " ".join(pt["name"].split())
    desc = pt["description"]
    folder = pt["folder"]
    combined = f"{raw_name}\n{desc}"

    # Extract star count from name first, then description
    stars = 0.0
    name_star_m = re.search(r"(\*{1,4})\s*$", raw_name)
    if name_star_m:
        stars = float(len(name_star_m.group(1)))
    else:
        desc_star_m = re.search(r"(\*{1,4})", desc[:120])
        if desc_star_m:
            stars = float(len(desc_star_m.group(1)))

    # Normalize shorthand .10a / .9+ / .8 grades to 5.x
    def normalize_grade_token(tok: str) -> str:
        t = tok.strip()
        if t.startswith("."):
            return "5" + t
        if t.lower().startswith("v"):
            return "V-easy" if "easy" in t.lower() else t.upper()
        return t

    grade = ""
    # Prefer grade in name first
    grade_pat = re.compile(
        r"(?:(?<!\d)(?:5?\.(?:[5-9]|1[0-5])(?:[a-d](?:/[a-d])?|[+-])?)|\b(?:V\d+(?:\s*[-/]\s*\d+)?[+-]?|V-easy|VB)\b|\b[AC]\d+[+-]?\b)",
        re.I,
    )
    m_name = grade_pat.search(raw_name)
    if m_name:
        grade = normalize_grade_token(m_name.group(0))
    else:
        m_desc = grade_pat.search(desc[:180])
        if m_desc:
            grade = normalize_grade_token(m_desc.group(0))

    # Clean route name by removing trailing stars, grades, and parenthetical "(1)"/"(MARKER MISPLACED)" noise
    clean_name = raw_name
    clean_name = re.sub(r"\s*\*{1,4}\s*$", "", clean_name)
    clean_name = re.sub(
        r"\s*[\(\[]?\s*(?:5?\.(?:[5-9]|1[0-5])(?:[a-d](?:/[a-d])?|[+-])?|V\d+(?:\s*[-/]\s*\d+)?[+-]?|V-easy|VB)\s*[\)\]]?",
        " ",
        clean_name,
        flags=re.I,
    )
    clean_name = re.sub(r"\s*\*{1,4}\s*", " ", clean_name)
    clean_name = " ".join(clean_name.split()).strip(" -–:,")
    if not clean_name:
        clean_name = raw_name

    # Climb types
    types: list[str] = []
    text_for_type = f"{combined} {folder}".lower()
    if re.search(r"\btrad\b|crack|handcrack|fist crack|offwidth|chimney", text_for_type):
        types.append("Trad")
    if re.search(r"\b(?:tr|top[\s-]*rope)\b", text_for_type):
        types.append("TR")
    if re.search(r"\bsport\b|bolt", text_for_type):
        types.append("Sport")
    if re.search(r"\bboulder(?:ing)?\b", text_for_type) or grade.upper().startswith("V"):
        if "Boulder" not in types:
            types.append("Boulder")
    if not types:
        if grade.startswith("5."):
            types = ["TR"]
        else:
            types = ["Boulder"]

    cleaned_desc = re.sub(r"^\(MARKER MISPLACED\)\s*", "", desc, flags=re.I).strip()
    cleaned_desc = re.sub(r"^\*{1,4}\s*", "", cleaned_desc).strip()

    return {
        "cleanName": clean_name,
        "grade": grade or "Unrated",
        "types": types,
        "stars": min(4.0, stars),
        "description": cleaned_desc[:650],
    }


def build_dataset(kml_data: dict[str, Any], mp_data: dict[str, Any], thecrag_ok: bool) -> dict[str, Any]:
    area_anchors = kml_data["areaAnchors"]
    poi_points = kml_data["pois"]
    climb_points = kml_data["climbs"]
    trails = kml_data["trails"]

    mp_areas = mp_data.get("areas", [])
    mp_routes = mp_data.get("routes", [])

    # 1. Build Area Anchor lookup from KML "Areas" folder
    anchor_by_norm: dict[str, dict[str, Any]] = {}
    for anc in area_anchors:
        anchor_by_norm[norm_name(anc["name"])] = anc

    def find_area_anchor(name: str) -> dict[str, Any] | None:
        nn = norm_name(name)
        if not nn:
            return None
        if nn in anchor_by_norm:
            return anchor_by_norm[nn]
        for k, anc in anchor_by_norm.items():
            if nn in k or k in nn:
                return anc
        return None

    areas_map: dict[str, dict[str, Any]] = {}
    default_center = (33.0014, -116.9735)

    def ensure_area(
        name: str,
        lat: float | None = None,
        lng: float | None = None,
        desc: str = "",
        mp_url: str | None = None,
    ) -> dict[str, Any]:
        clean_title = clean_area_title(name)
        if clean_title.lower() in FAKE_FOLDER_NAMES:
            clean_title = "Mount Woodson Summit"
        aid = slugify(clean_title)
        if aid in areas_map:
            existing = areas_map[aid]
            if desc and not existing["description"]:
                existing["description"] = desc
            if mp_url and existing["mpUrl"] == MP_ROOT_URL:
                existing["mpUrl"] = mp_url
            return existing

        anchor = find_area_anchor(clean_title)
        final_lat, final_lng = lat, lng
        if anchor is not None:
            final_lat, final_lng = anchor["lat"], anchor["lng"]
        elif final_lat is None or final_lng is None or not in_bounds(final_lat, final_lng):
            final_lat, final_lng = default_center

        area = {
            "id": aid,
            "name": clean_title,
            "description": desc or f"Granite climbing sector on Mount Woodson ({clean_title}).",
            "lat": round(final_lat, 6),
            "lng": round(final_lng, 6),
            "elevationFt": None,
            "routeCount": 0,
            "typesSummary": {"Boulder": 0, "Trad": 0, "TR": 0, "Sport": 0, "Aid": 0},
            "gradeRange": "",
            "mpUrl": mp_url or MP_ROOT_URL,
            "theCragUrl": THECRAG_URL,
        }
        areas_map[aid] = area
        return area

    # Seed official areas from MP first, then add any unmatched KML Areas
    for ma in mp_areas:
        ensure_area(
            name=ma["name"],
            lat=ma.get("lat"),
            lng=ma.get("lng"),
            desc=ma.get("description", ""),
            mp_url=ma.get("url"),
        )
    for anc in area_anchors:
        if find_area_anchor(anc["name"]):
            # Ensure only if not already represented by a matching MP area
            already = any(
                norm_name(a["name"]) == norm_name(anc["name"])
                or norm_name(anc["name"]) in norm_name(a["name"])
                or norm_name(a["name"]) in norm_name(anc["name"])
                for a in areas_map.values()
            )
            if not already:
                ensure_area(
                    name=anc["name"],
                    lat=anc["lat"],
                    lng=anc["lng"],
                    desc=anc["description"],
                )

    # 2. Index MP routes and enrich/deduplicate
    routes_list: list[dict[str, Any]] = []
    routes_by_norm: dict[str, list[dict[str, Any]]] = {}
    seen_mp_urls: set[str] = set()

    for idx, mr in enumerate(mp_routes):
        if mr.get("url") in seen_mp_urls:
            continue
        seen_mp_urls.add(mr.get("url", ""))
        area_obj = ensure_area(
            mr.get("areaName") or "Mount Woodson Summit",
            lat=mr.get("areaLat"),
            lng=mr.get("areaLng"),
            mp_url=mr.get("areaUrl"),
        )
        has_exact = bool(
            mr.get("areaLat")
            and mr.get("areaLng")
            and in_bounds(mr["areaLat"], mr["areaLng"])
        )
        r_lat = mr["areaLat"] if has_exact else area_obj["lat"]
        r_lng = mr["areaLng"] if has_exact else area_obj["lng"]

        route_obj = {
            "id": f"mp-{area_obj['id']}-{slugify(mr['name'])}-{idx}",
            "name": mr["name"],
            "areaId": area_obj["id"],
            "areaName": area_obj["name"],
            "subArea": mr.get("subArea") or area_obj["name"],
            "types": mr["types"],
            "grade": mr["grade"],
            "gradeSort": parse_grade_sort(mr["grade"]),
            "stars": mr["stars"],
            "pitches": mr.get("pitches", 1),
            "lengthFt": mr.get("lengthFt"),
            "lat": round(r_lat, 6),
            "lng": round(r_lng, 6),
            "hasExactGps": has_exact,
            "description": "",
            "imageUrl": None,
            "mpUrl": mr.get("url") or area_obj["mpUrl"],
        }
        routes_list.append(route_obj)
        routes_by_norm.setdefault(norm_route_name(mr["name"]), []).append(route_obj)

    # 3. Match KML climb pins against MP routes (enrich in-place) OR assign to nearest real Area
    all_area_values = list(areas_map.values())

    def nearest_area(lat: float, lng: float) -> dict[str, Any]:
        best = all_area_values[0]
        best_dist = float("inf")
        for a in all_area_values:
            d = haversine_m(lat, lng, a["lat"], a["lng"])
            if d < best_dist:
                best_dist = d
                best = a
        return best

    seen_kml_keys: set[str] = set()
    enriched_count = 0
    added_kml_count = 0

    for idx, pt in enumerate(climb_points):
        parsed = parse_kml_climb(pt)
        clean_name = parsed["cleanName"]
        n_key = norm_route_name(clean_name)

        # Skip generic placeholder boulders with no name/grade info if completely blank
        if not n_key:
            continue

        # Try exact normalized route name match in MP routes (must be within 350m of MP area)
        matched_mp = None
        candidates = routes_by_norm.get(n_key, [])
        if candidates:
            closest = min(
                candidates,
                key=lambda c: haversine_m(pt["lat"], pt["lng"], c["lat"], c["lng"]),
            )
            if haversine_m(pt["lat"], pt["lng"], closest["lat"], closest["lng"]) < 350:
                matched_mp = closest
        else:
            # Fuzzy prefix/substring match only when close geographically (<450m) and length >= 5
            if len(n_key) >= 5:
                for k_norm, cands in routes_by_norm.items():
                    if len(k_norm) >= 5 and (n_key in k_norm or k_norm in n_key):
                        for c in cands:
                            if haversine_m(pt["lat"], pt["lng"], c["lat"], c["lng"]) < 450:
                                matched_mp = c
                                break
                    if matched_mp:
                        break

        if matched_mp is not None:
            matched_mp["lat"] = pt["lat"]
            matched_mp["lng"] = pt["lng"]
            matched_mp["hasExactGps"] = True
            if parsed["description"] and not matched_mp["description"]:
                matched_mp["description"] = parsed["description"]
            if pt.get("imageUrl") and not matched_mp["imageUrl"]:
                matched_mp["imageUrl"] = pt["imageUrl"]
            if matched_mp["grade"] == "Unrated" and parsed["grade"] != "Unrated":
                matched_mp["grade"] = parsed["grade"]
                matched_mp["gradeSort"] = parse_grade_sort(parsed["grade"])
            if matched_mp["stars"] == 0 and parsed["stars"] > 0:
                matched_mp["stars"] = parsed["stars"]
            enriched_count += 1
            continue

        # Unmatched KML climb -> assign to nearest real climbing area
        target_area = nearest_area(pt["lat"], pt["lng"])
        dedup_key = f"{target_area['id']}::{n_key}"
        if dedup_key in seen_kml_keys:
            continue
        seen_kml_keys.add(dedup_key)

        mp_link_m = re.search(
            r"https?://www\.mountainproject\.com/route/[^\s\"'<>]+", pt["description"]
        )
        r_mp_url = mp_link_m.group(0) if mp_link_m else target_area["mpUrl"]

        new_route = {
            "id": f"kml-{target_area['id']}-{slugify(clean_name)}-{idx}",
            "name": clean_name,
            "areaId": target_area["id"],
            "areaName": target_area["name"],
            "subArea": target_area["name"],
            "types": parsed["types"],
            "grade": parsed["grade"],
            "gradeSort": parse_grade_sort(parsed["grade"]),
            "stars": parsed["stars"],
            "pitches": 1,
            "lengthFt": None,
            "lat": pt["lat"],
            "lng": pt["lng"],
            "hasExactGps": True,
            "description": parsed["description"],
            "imageUrl": pt.get("imageUrl"),
            "mpUrl": r_mp_url,
        }
        routes_list.append(new_route)
        added_kml_count += 1

    print(
        f"[Merge] Enriched {enriched_count} MP routes with exact KML GPS; "
        f"added {added_kml_count} unique KML climbs into nearest areas"
    )

    # 4. Recompute Area stats & refine centroids
    routes_by_area: dict[str, list[dict[str, Any]]] = {}
    for r in routes_list:
        routes_by_area.setdefault(r["areaId"], []).append(r)

    final_areas: list[dict[str, Any]] = []
    for aid, area in areas_map.items():
        a_routes = routes_by_area.get(aid, [])
        if not a_routes:
            continue
        anchor = find_area_anchor(area["name"])
        if anchor:
            area["lat"] = anchor["lat"]
            area["lng"] = anchor["lng"]
        else:
            exact_pts = [(r["lat"], r["lng"]) for r in a_routes if r["hasExactGps"]]
            if exact_pts:
                area["lat"] = round(sum(p[0] for p in exact_pts) / len(exact_pts), 6)
                area["lng"] = round(sum(p[1] for p in exact_pts) / len(exact_pts), 6)

        types_summary = {"Boulder": 0, "Trad": 0, "TR": 0, "Sport": 0, "Aid": 0}
        v_grades: list[tuple[float, str]] = []
        yds_grades: list[tuple[float, str]] = []
        for r in a_routes:
            for t in r["types"]:
                if t in types_summary:
                    types_summary[t] += 1
            gs = r["gradeSort"]
            if 100 <= gs < 200:
                v_grades.append((gs, r["grade"]))
            elif 200 <= gs < 300:
                yds_grades.append((gs, r["grade"]))

        parts: list[str] = []
        if v_grades:
            v_grades.sort(key=lambda x: x[0])
            parts.append(
                v_grades[0][1]
                if v_grades[0][1] == v_grades[-1][1]
                else f"{v_grades[0][1]}–{v_grades[-1][1]}"
            )
        if yds_grades:
            yds_grades.sort(key=lambda x: x[0])
            parts.append(
                yds_grades[0][1]
                if yds_grades[0][1] == yds_grades[-1][1]
                else f"{yds_grades[0][1]}–{yds_grades[-1][1]}"
            )

        area["routeCount"] = len(a_routes)
        area["typesSummary"] = types_summary
        area["gradeRange"] = " / ".join(parts) if parts else "Mixed"
        final_areas.append(area)

    final_areas.sort(key=lambda a: a["routeCount"], reverse=True)
    routes_list.sort(key=lambda r: (-r["stars"], r["gradeSort"], r["name"]))

    # 5. Build dedicated pointsOfInterest list
    pois_out: list[dict[str, Any]] = []
    seen_poi: set[str] = set()
    for idx, p in enumerate(poi_points):
        pid = slugify(p["name"])
        if pid in seen_poi:
            continue
        seen_poi.add(pid)
        low = p["name"].lower()
        cat = "parking" if "parking" in low else "trailhead" if "trail" in low else "landmark"
        pois_out.append(
            {
                "id": f"poi-{pid}-{idx}",
                "name": p["name"],
                "category": cat,
                "lat": p["lat"],
                "lng": p["lng"],
                "description": p["description"],
            }
        )

    sources_used = ["Google My Map KML"]
    if mp_routes:
        sources_used.append("Mountain Project")
    if thecrag_ok:
        sources_used.append("theCrag")

    all_lats = [a["lat"] for a in final_areas] + [r["lat"] for r in routes_list]
    all_lngs = [a["lng"] for a in final_areas] + [r["lng"] for r in routes_list]

    dataset = {
        "meta": {
            "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
            "sourcesUsed": sources_used,
            "mpBlocked": mp_data.get("blocked", False),
            "theCragBlocked": not thecrag_ok,
            "areaCount": len(final_areas),
            "routeCount": len(routes_list),
            "poiCount": len(pois_out),
            "kmlPointCount": len(climb_points) + len(area_anchors) + len(poi_points),
            "bounds": {
                "minLat": round(min(all_lats), 6) if all_lats else 32.99,
                "maxLat": round(max(all_lats), 6) if all_lats else 33.01,
                "minLng": round(min(all_lngs), 6) if all_lngs else -116.99,
                "maxLng": round(max(all_lngs), 6) if all_lngs else -116.96,
            },
        },
        "areas": final_areas,
        "routes": routes_list,
        "trails": trails,
        "pointsOfInterest": pois_out,
    }
    return dataset


def main() -> None:
    kml_data = fetch_and_parse_kml()
    mp_data = fetch_mountain_project()
    thecrag_ok = probe_thecrag()

    dataset = build_dataset(kml_data, mp_data, thecrag_ok)
    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUT_FILE.write_text(json.dumps(dataset, indent=2), encoding="utf-8")

    type_counts: dict[str, int] = {}
    exact_gps_count = 0
    unrated_count = 0
    for r in dataset["routes"]:
        if r["hasExactGps"]:
            exact_gps_count += 1
        if r["grade"] == "Unrated":
            unrated_count += 1
        for t in r["types"]:
            type_counts[t] = type_counts.get(t, 0) + 1

    print("\n=== Clean Mount Woodson Dataset Summary ===")
    print(f"Output:    {OUT_FILE}")
    print(f"Sources:   {', '.join(dataset['meta']['sourcesUsed'])}")
    print(f"Areas:     {dataset['meta']['areaCount']}")
    print(f"Routes:    {dataset['meta']['routeCount']} ({exact_gps_count} exact GPS, {unrated_count} unrated)")
    print(f"POIs:      {dataset['meta']['poiCount']}")
    print(f"Trails:    {len(dataset['trails'])}")
    print(f"Types:     {type_counts}")
    print("Top 10 areas:")
    for a in dataset["areas"][:10]:
        print(f"  - {a['name']}: {a['routeCount']} routes ({a['gradeRange']})")


if __name__ == "__main__":
    main()
