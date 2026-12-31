"""Stream a local Geofabrik PBF into a small, reusable search file."""
import json
from pathlib import Path
import sys

import osmium
import shapely
from itertools import batched
from shapely.geometry import Polygon

source = Path(sys.argv[1])
processor = osmium.FileProcessor(source).with_locations().with_filter(
    osmium.filter.KeyFilter("addr:housenumber", "shop", "place", "entrance")
)
timestamp = processor.header.get("osmosis_replication_timestamp")
if not timestamp:
    sys.exit("Missing replication timestamp. Use a dated Geofabrik PBF.")


def municipalities():
    # Match a place node and each candidate to the same municipal boundary.
    factory = osmium.geom.WKBFactory()
    polygons, refs = [], []
    areas = (osmium.FileProcessor(source)
             .with_areas(osmium.filter.TagFilter(("boundary", "administrative")),
                         osmium.filter.TagFilter(("admin_level", "7")))
             .with_filter(osmium.filter.EntityFilter(osmium.osm.AREA))
             .with_filter(osmium.filter.TagFilter(("admin_level", "7"))))
    for area in areas:
        if area.from_way() or area.tags.get("boundary") != "administrative":
            continue
        shape = shapely.from_wkb(factory.create_multipolygon(area))
        if shape.is_valid:
            polygons.append(shape)
            refs.append(f"relation/{area.orig_id()}")
    print(len(refs), "municipal boundaries")
    return shapely.STRtree(polygons), refs


def features():
    # OSM nodes precede ways. Only attach entrances that are actual vertices
    # of an addressed outline, never an arbitrary nearby building.
    entrances = {}
    for obj in processor:
        tags = obj.tags
        if obj.is_node() and tags.get("entrance", "no") != "no":
            if obj.location.valid() and "addr:housenumber" not in tags:
                entrances[obj.id] = (tags["entrance"], tags.get("addr:street"))
        place = tags.get("place", "")
        city = place in {"city", "town", "village", "suburb", "municipality"}
        if not (city or "addr:housenumber" in tags or "shop" in tags or
                ("entrance" in tags and "addr:street" in tags)):
            continue
        if obj.is_node() and obj.location.valid():
            lon, lat = obj.location.lon, obj.location.lat
            feature = "node"
        elif obj.is_way() and obj.is_closed() and len(obj.nodes) >= 4:
            if not all(n.location.valid() for n in obj.nodes):
                continue
            polygon = Polygon([(n.lon, n.lat) for n in obj.nodes])
            if not polygon.is_valid:
                continue
            # A point on the footprint is a review aid, never an entrance.
            point = polygon.representative_point()
            lon, lat = round(point.x, 7), round(point.y, 7)
            feature = "way"
        else:
            continue
        if feature == "way" and "building" in tags and "addr:housenumber" in tags and "addr:street" in tags:
            for n in list(obj.nodes)[:-1]:
                if n.ref not in entrances:
                    continue
                entrance, street = entrances[n.ref]
                if street and street != tags["addr:street"]:
                    continue
                yield dict(ref=f"node/{n.ref}", latitude=n.lat, longitude=n.lon,
                           entrance=entrance, outline=f"way/{obj.id}",
                           **{key: tags[key] for key in ("addr:city", "addr:street", "addr:housenumber") if key in tags})
        fields = ("name", "name:el", "name:en", "alt_name", "addr:street", "addr:housenumber",
                  "addr:city", "addr:unit", "level", "entrance", "building", "shop", "place")
        yield dict(ref=f"{feature}/{obj.id}", latitude=lat, longitude=lon,
                   **{key: tags[key] for key in fields if key in tags})

def indexed():
    boundaries, refs = municipalities()
    for batch in batched(features(), 4096):
        points = shapely.points([(r["longitude"], r["latitude"]) for r in batch])
        for i, j in boundaries.query(points, predicate="within").T:
            batch[i]["municipality"] = refs[j]
        yield from batch


output = source.with_suffix(".ndjson")
with output.with_suffix(".partial").open("w", encoding="utf-8") as file:
    print(json.dumps(dict(source=source.name, timestamp=timestamp)), file=file)
    for row in indexed():
        print(json.dumps(row, ensure_ascii=False, separators=(",", ":")), file=file)
output.with_suffix(".partial").replace(output)
print(output, timestamp)
