"""Bake public/assets/basemap.svg from tools/geo/*.json (Natural Earth 1:10m,
public domain, via Biblia Chronos - MIT). Same Mercator extent/projection as
their geo.ts so place coordinates project identically."""
import json, math, os

WEST, EAST, SOUTH, NORTH = -12, 80, 4, 50
MAP_W = 1600
GEO = os.path.join(os.path.dirname(__file__), 'geo')
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'basemap.svg')

R = MAP_W / math.radians(EAST - WEST)
merc = lambda lat: math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
TOP = R * merc(NORTH)
MAP_H = round(TOP - R * merc(SOUTH))

def project(lng, lat):
    return (R * math.radians(lng - WEST), TOP - R * merc(lat))

def ring_d(coords):
    pts = [project(lng, lat) for lng, lat in coords]
    return 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + 'Z'

def poly_d(coords):  # linestring -> path
    pts = [project(lng, lat) for lng, lat in coords]
    return 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in pts)

def collect(geom, kind):
    """yield coordinate arrays for Polygon/MultiPolygon (kind='poly') or
    LineString/MultiLineString (kind='line'), recursively."""
    t = geom.get('type')
    if t == 'GeometryCollection':
        for g in geom.get('geometries', []):
            yield from collect(g, kind)
    elif t == 'Feature':
        yield from collect(geom.get('geometry') or {}, kind)
    elif t == 'FeatureCollection':
        for f in geom.get('features', []):
            yield from collect(f, kind)
    elif kind == 'poly' and t == 'Polygon':
        yield geom['coordinates']
    elif kind == 'poly' and t == 'MultiPolygon':
        yield from geom['coordinates']
    elif kind == 'line' and t == 'LineString':
        yield geom['coordinates']
    elif kind == 'line' and t == 'MultiLineString':
        yield from geom['coordinates']

def load(name):
    return json.load(open(os.path.join(GEO, name)))

land_d = ''.join(ring_d(r) for poly in collect(load('land.json'), 'poly') for r in poly)
lakes_d = ''.join(ring_d(r) for poly in collect(load('lakes.json'), 'poly') for r in poly)
rivers_d = ''.join(poly_d(ls) for ls in collect(load('rivers.json'), 'line'))

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{MAP_W}" height="{MAP_H}" viewBox="0 0 {MAP_W} {MAP_H}" preserveAspectRatio="xMidYMid meet">
<rect width="{MAP_W}" height="{MAP_H}" fill="#e2ebec"/>
<path d="{land_d}" fill="#f0e9d8" stroke="#cbbfa2" stroke-width="1.1"/>
<path d="{rivers_d}" fill="none" stroke="#a8bfca" stroke-width="1.3"/>
<path d="{lakes_d}" fill="#dae6e7"/>
</svg>'''
os.makedirs(os.path.dirname(OUT), exist_ok=True)
open(OUT, 'w').write(svg)
print('basemap', MAP_W, 'x', MAP_H, len(svg) // 1024, 'KB')
