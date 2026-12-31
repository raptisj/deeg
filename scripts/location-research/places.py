"""Reduce an official Overture CLI Places download to a local, contact-free index."""
import json
from pathlib import Path
import sys

import pyarrow.parquet as pq
import shapely

path = Path(sys.argv[1])
state = json.loads(Path(str(path) + ".state").read_text())
if state["theme"] != "places" or state["type"] != "place":
    sys.exit("Expected an Overture Places download")
output = path.with_suffix(".ndjson")
keys = ["id", "geometry", "names", "addresses", "operating_status", "confidence",
        "taxonomy", "sources"]
source = pq.ParquetFile(path)
with output.with_suffix(".partial").open("w", encoding="utf-8") as file:
    print(json.dumps({"release": state["last_release"], "bounds": state["bbox"],
                      "rows": source.metadata.num_rows}), file=file)
    for batch in source.iter_batches(batch_size=8192, columns=keys):
        points = shapely.from_wkb(batch.column("geometry").to_numpy(zero_copy_only=False))
        for point, row in zip(points, batch.to_pylist()):
            if point is None or point.geom_type != "Point" or point.is_empty:
                continue
            names = row["names"] or {}
            if not names.get("primary"):
                continue
            addresses = row["addresses"] or [{}]
            if all(a.get("country") not in (None, "GR") for a in addresses):
                continue
            sources = [dict(dataset=s["dataset"], license=s["license"], updated=s["update_time"])
                       for s in row["sources"] or [] if not s.get("property")]
            for a in addresses:
                if a.get("country") not in (None, "GR"):
                    continue
                place = dict(id=row["id"], latitude=point.y, longitude=point.x,
                             name=names["primary"], aliases=list(dict(names.get("common") or []).values()),
                             street=a.get("freeform"), city=a.get("locality"),
                             category=(row["taxonomy"] or {}).get("primary"),
                             status=row["operating_status"], confidence=row["confidence"], sources=sources)
                print(json.dumps(place, ensure_ascii=False, allow_nan=False, separators=(",", ":")), file=file)
output.with_suffix(".partial").replace(output)
print(output)
