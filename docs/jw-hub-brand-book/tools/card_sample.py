# -*- coding: utf-8 -*-
"""ბრენდ-ბუქის უბნის ბარათის ნიმუში: data-dev/db.json-ის №21 და №101 ბარათების ჩარჩოდან OSM-ის ფონი
(ფილები მობრუნებით, როგორც public/card/render.js-ში) → project/card-sample-<N>.jpg (75 %, JPEG 82) და საზღვარი/ნახაზები/QR
ბარათის პიქსელებში → project/card-sample.json, რომლიდანაც gen_card_mock.js SVG-ს აწყობს.
გაშვება: python tools/card_sample.py (საჭიროა Pillow და qrcode; ფილები %TEMP%/ubnebi-osm-tiles-ში ქეშირდება).
ნიმუშის ნახაზები (სახლების ნომრები 12/14, ისარი) json-ში ხელით არის შერჩეული — გადაწერისას თავიდან დაამატე."""
import json, math, os, urllib.request
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT = os.path.join(ROOT, "docs", "jw-hub-brand-book", "project")
CACHE = os.path.join(os.environ.get("TEMP", os.path.dirname(__file__)), "ubnebi-osm-tiles")
os.makedirs(CACHE, exist_ok=True)

W, H, HEADER = 1748, 1122, 110
MAP_H = H - HEADER
TILE = 256
MAXZ = 19

db = json.load(open(os.path.join(ROOT, "data-dev", "db.json"), encoding="utf-8"))
terr = {str(t["number"]): t for t in db["territories"]}
cards = {c["id"]: c for c in db["cards"]}


def crs(lat, lng, z):
    n = TILE * 2 ** z
    x = (lng + 180) / 360 * n
    la = math.radians(lat)
    y = (1 - math.log(math.tan(la) + 1 / math.cos(la)) / math.pi) / 2 * n
    return x, y


def tile(x, y, z):
    p = os.path.join(CACHE, f"{z}_{x}_{y}.png")
    if not os.path.exists(p):
        req = urllib.request.Request(
            f"https://tile.openstreetmap.org/{z}/{x}/{y}.png",
            headers={"User-Agent": "ubnebi-brandbook-sample/1.0 (docs; contact: local)"},
        )
        with urllib.request.urlopen(req, timeout=30) as r:
            open(p, "wb").write(r.read())
    return Image.open(p).convert("RGB")


def build(number, map_w, scale=1.0):
    t = terr[number]
    c = cards[t["id"]]
    fr = c["frame"]
    zt = min(MAXZ, math.ceil(fr["zoom"]))
    s = 2 ** (fr["zoom"] - zt)  # ბარათის პიქსელი ერთ ფილის პიქსელზე
    th = math.radians(fr["bearing"])
    cos, sin = math.cos(th), math.sin(th)
    ox, oy = crs(fr["lat"], fr["lng"], zt)

    # ბარათი → CRS (ფილის პიქსელი zt-ზე)
    def to_src(x, y):
        u, v = (x - map_w / 2) / s, (y - MAP_H / 2) / s
        return ox + u * cos + v * sin, oy - u * sin + v * cos

    # CRS → ბარათი
    def to_card(lat, lng):
        px, py = crs(lat, lng, zt)
        u, v = px - ox, py - oy
        return map_w / 2 + s * (u * cos - v * sin), MAP_H / 2 + s * (u * sin + v * cos)

    corners = [to_src(0, 0), to_src(map_w, 0), to_src(map_w, MAP_H), to_src(0, MAP_H)]
    minx = min(p[0] for p in corners); maxx = max(p[0] for p in corners)
    miny = min(p[1] for p in corners); maxy = max(p[1] for p in corners)
    tx0, tx1 = int(minx // TILE), int(maxx // TILE)
    ty0, ty1 = int(miny // TILE), int(maxy // TILE)
    big = Image.new("RGB", ((tx1 - tx0 + 1) * TILE, (ty1 - ty0 + 1) * TILE), (242, 239, 233))
    n = 0
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            big.paste(tile(tx, ty, zt), ((tx - tx0) * TILE, (ty - ty0) * TILE))
            n += 1
    X0, Y0 = tx0 * TILE, ty0 * TILE
    # PIL AFFINE: გამომავალი (x,y) → შემავალი (a x + b y + c, d x + e y + f); გამომავალი — ბარათის პიქსელი × scale
    k = 1 / scale
    a, b = k * cos / s, k * sin / s
    cc = ox - X0 - (map_w / 2) * cos / s - (MAP_H / 2) * sin / s
    d, e = -k * sin / s, k * cos / s
    ff = oy - Y0 + (map_w / 2) * sin / s - (MAP_H / 2) * cos / s
    out = big.transform((round(map_w * scale), round(MAP_H * scale)), Image.AFFINE, (a, b, cc, d, e, ff), resample=Image.BICUBIC)

    def ring_path(ring):
        pts = [to_card(lng_lat[1], lng_lat[0]) for lng_lat in ring]
        return "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"

    def poly_path(geom):
        polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
        return " ".join(ring_path(r) for poly in polys for r in poly)

    def line_pts(coords):
        return [to_card(c[1], c[0]) for c in coords]

    info = {
        "number": number,
        "name": t.get("name", ""),
        "frame": fr,
        "tiles": n,
        "zt": zt,
        "boundary": poly_path(t["geometry"]),
        "qr": c.get("qr"),
        "qrCard": to_card(c["qr"]["lat"], c["qr"]["lng"]) if c.get("qr") else None,
        "building": c.get("building"),
        "overlays": [],
    }
    for f in c.get("overlays") or []:
        kind = f["properties"].get("kind")
        g = f["geometry"]
        if g["type"] == "Point":
            info["overlays"].append({"kind": kind, "p": f["properties"], "pt": to_card(g["coordinates"][1], g["coordinates"][0])})
        elif g["type"] == "LineString":
            info["overlays"].append({"kind": kind, "p": f["properties"], "pts": line_pts(g["coordinates"])})
        else:
            info["overlays"].append({"kind": kind, "p": f["properties"], "path": poly_path(g)})
    # კომპასი: აზიმუტი ცენტრისკენ (settings.cardCenter) მინუს bearing
    cc_ = db["settings"]["cardCenter"]
    ax, ay = crs(fr["lat"], fr["lng"], 18)
    bx, by = crs(cc_["lat"], cc_["lng"], 18)
    geo = (math.degrees(math.atan2(bx - ax, -(by - ay))) + 360) % 360
    info["compassAngle"] = (geo - fr["bearing"]) % 360
    return out, info


if __name__ == "__main__":
    import qrcode

    result = {}
    for number, map_w, name in (("21", W, "card-sample-21.jpg"), ("101", W // 2, "card-sample-101.jpg")):
        img, info = build(number, map_w, scale=0.75)
        img.save(os.path.join(OUT, name), "JPEG", quality=82, optimize=True, progressive=True)
        print(name, img.size, os.path.getsize(os.path.join(OUT, name)) // 1024, "KB", "tiles", info["tiles"], "z", info["zt"])
        if info["qr"]:
            q = info["qr"]
            url = f"https://maps.google.com/?q={float(q['lat']):.5f},{float(q['lng']):.5f}"
            qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=0)
            qr.add_data(url)
            qr.make(fit=True)
            m = qr.get_matrix()
            info["qrModules"] = len(m)
            info["qrDark"] = [[c for c, v in enumerate(row) if v] for row in m]
            info["qrUrl"] = url
        result[number] = info
    json.dump(result, open(os.path.join(OUT, "card-sample.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print("ok")
