#!/usr/bin/env python3
"""Build hrdem/catalog/ — the COPC tile index for NRCan CanElevation LiDAR point clouds.

NRCan publishes the point clouds as COPC files on S3, one folder per acquisition project. This lists each project's
folder and reads the first 375 bytes of every tile (the LAS 1.4 header: bounds and point count) by HTTP range request,
then writes one small JSON per project plus catalog/index.json, which names every project, its coordinate system and
its extent. The explorer loads index.json, then only the project files that cover the square.

Adapted from Fraxinus HabLab's scripts/build-nrcan-catalog.py.

  python3 tools/build-copc-index.py PEI/Prince_Edward_Island_2020 NB/Fredericton_2024 ...
  python3 tools/build-copc-index.py --atlantic        # every PEI, NB and NL project
"""
import argparse, concurrent.futures as cf, json, os, re, ssl, struct, sys, urllib.parse, urllib.request

BASE = "https://canelevation-lidar-point-clouds.s3.ca-central-1.amazonaws.com/"
PREFIX = "pointclouds_nuagespoints/"
CA = os.environ.get("SSL_CERT_FILE") or ("/root/.ccr/ca-bundle.crt" if os.path.exists("/root/.ccr/ca-bundle.crt") else None)
CTX = ssl.create_default_context(cafile=CA)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "catalog")
JURISDICTION = {"PEI": "Prince Edward Island", "NB": "New Brunswick", "NL": "Newfoundland and Labrador", "HC": "Nova Scotia", "UNIV_SHERBROOKE": "Newfoundland and Labrador"}


def get(url, headers=None):
    err = None
    for _ in range(5):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=headers or {}), context=CTX, timeout=60).read()
        except Exception as e:
            err = e
    raise err


def ls(prefix, delimiter=None):
    keys, prefixes, token = [], [], None
    while True:
        q = {"list-type": "2", "max-keys": "1000", "prefix": prefix}
        if delimiter:
            q["delimiter"] = delimiter
        if token:
            q["continuation-token"] = token
        x = get(BASE + "?" + urllib.parse.urlencode(q)).decode()
        keys += [(k, int(s)) for k, s in re.findall(r"<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>", x)]
        prefixes += re.findall(r"<CommonPrefixes><Prefix>([^<]+)</Prefix>", x)
        m = re.search(r"<NextContinuationToken>([^<]+)<", x)
        if not m:
            return keys, prefixes
        token = m.group(1)


def header(key):
    try:
        b = get(BASE + urllib.parse.quote(key), {"Range": "bytes=0-374"})
        mx, mnx, my, mny = struct.unpack("<4d", b[179:211])
        return [round(mnx), round(mny), round(mx), round(my), struct.unpack("<Q", b[247:255])[0]]
    except Exception as e:
        print("failed", key, e, file=sys.stderr)
        return None


def epsg(key):
    t = get(BASE + urllib.parse.quote(key), {"Range": "bytes=0-65535"}).decode("latin1")
    m = re.search(r'PROJCS\["[^"]*UTM zone (\d+)N', t)
    return {"19": "EPSG:2960", "20": "EPSG:2961", "21": "EPSG:2962", "22": "EPSG:3761"}.get(m.group(1)) if m else None


def build(project):
    keys = [k for k, _ in ls(PREFIX + project + "/")[0] if k.endswith(".copc.laz")]
    if not keys:
        print(project, "no COPC tiles", file=sys.stderr)
        return None
    crs = epsg(keys[0])
    if not crs:
        print(project, "coordinate system not recognised — skipped", file=sys.stderr)
        return None
    with cf.ThreadPoolExecutor(48) as ex:
        hs = list(ex.map(header, keys))
    stem = PREFIX + project + "/"
    tiles = [[k[len(stem):-len(".copc.laz")]] + h for k, h in zip(keys, hs) if h and h[4] > 0]
    if not tiles:
        return None
    slug = re.sub(r"[^A-Za-z0-9]+", "_", project).strip("_").lower()
    json.dump({"prefix": project + "/", "suffix": ".copc.laz", "fields": ["name", "minx", "miny", "maxx", "maxy", "points"], "tiles": tiles},
              open(os.path.join(OUT, slug + ".json"), "w"), separators=(",", ":"))
    top, name = project.split("/", 1)
    yr = re.findall(r"(20[0-3]\d)", name)
    entry = {"id": project, "label": re.sub(r"^(FHIMP_PICAI_|\d+(_\d+)*_)", "", name).replace("_", " ").strip(), "jurisdiction": JURISDICTION.get(top, "Newfoundland and Labrador" if "NL_" in name or "St_Johns" in name else top),
             "year": int(yr[-1]) if yr else None, "crs": crs, "tiles": len(tiles), "points": sum(t[5] for t in tiles),
             "bbox": [min(t[1] for t in tiles), min(t[2] for t in tiles), max(t[3] for t in tiles), max(t[4] for t in tiles)], "file": slug + ".json"}
    print(project, len(tiles), "tiles", crs, flush=True)
    return entry


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("projects", nargs="*")
    ap.add_argument("--atlantic", action="store_true")
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    projects = list(a.projects)
    if a.atlantic:
        for top in ("PEI", "NB", "NL", "UNIV_SHERBROOKE"):
            projects += [p[len(PREFIX):-1] for p in ls(PREFIX + top + "/", "/")[1]]
        projects += [p[len(PREFIX):-1] for p in ls(PREFIX + "NRCAN/", "/")[1] if "_NL_" in p or "St_Johns" in p]
    path = os.path.join(OUT, "index.json")
    idx = json.load(open(path)) if os.path.exists(path) else {"provider": "Natural Resources Canada — CanElevation Series, LiDAR Point Clouds (COPC)", "licence": "Open Government Licence – Canada", "baseUrl": BASE + PREFIX, "projects": []}
    for p in projects:
        e = build(p)
        if e:
            idx["projects"] = [q for q in idx["projects"] if q["id"] != p] + [e]
            json.dump(idx, open(path, "w"), indent=1)
    print("index:", len(idx["projects"]), "projects,", sum(p["tiles"] for p in idx["projects"]), "tiles")


if __name__ == "__main__":
    main()
