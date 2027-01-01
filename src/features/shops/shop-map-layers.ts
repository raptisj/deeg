import { Map as LibreMap, Marker, NavigationControl, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { shopBounds, type Camera, type Points, type Position } from "@/lib/shop-map";

const maxZoom = 19;
const sourceId = "deeg-shops";
type Options = {
  container: HTMLElement;
  styleUrl: string;
  label: (index: number) => string;
  select: (indices: number[], origin: HTMLElement) => void;
  ready: () => void;
  fail: () => void;
};

export function mountMap({ container, styleUrl, select, label, ready, fail }: Options) {
  const map = new LibreMap({
    container, style: styleUrl, maxZoom, renderWorldCopies: false,
    dragRotate: false, pitchWithRotate: false, maxPitch: 0,
    attributionControl: { compact: true },
    transformRequest: url => ({ url, credentials: "same-origin", referrerPolicy: "no-referrer" }),
  });
  const markers = new Map<string, Marker>();
  let points: Points;
  let revision = 0;
  let selected: number | undefined;
  let disposed = false;
  const error = () => { if (!disposed) fail(); };
  map.on("error", error);
  map.on("webglcontextlost", error);
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");

  function fit() {
    const bounds = shopBounds(points);
    if (!bounds) return;
    const [a,b] = bounds;
    if (a[0] === b[0] && a[1] === b[1]) map.jumpTo({ center: a, zoom: 16 });
    else map.fitBounds(bounds, { padding: { top: 132, right: 68, bottom: 55, left: 55 }, maxZoom: 16, duration: 0 });
  }

  async function expand(source: GeoJSONSource, id: number, count: number, center: Position, button: HTMLElement) {
    const current = revision;
    const zoom = await source.getClusterExpansionZoom(id);
    if (current !== revision) return;
    if (map.getZoom() < maxZoom - 0.01) {
      map.easeTo({ center, zoom: Math.min(maxZoom, zoom), duration: 350 });
      map.getCanvas().focus({ preventScroll: true });
      return;
    }
    const leaves = await source.getClusterLeaves(id, count, 0);
    if (current !== revision) return;
    select(leaves.map(f => f.properties!.index), button);
  }

  // MapLibre clusters points in its worker. Reconcile only the visible HTML buttons
  // so keyboard focus survives pans and tile boundaries never duplicate a branch.
  function sync() {
    const source = map.getSource<GeoJSONSource>(sourceId);
    if (!source || !map.isSourceLoaded(sourceId)) return;
    const visible = new Set<string>();
    const bounds = map.getBounds();
    for (const feature of map.querySourceFeatures(sourceId)) {
      if (feature.geometry.type !== "Point") continue;
      const center = feature.geometry.coordinates as Position;
      if (!bounds.contains(center)) continue;
      const { cluster, cluster_id: id, point_count: count, index } = feature.properties;
      const key = cluster ? "c" + id : "p" + index;
      visible.add(key);
      if (markers.has(key)) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "grid size-11 cursor-pointer place-items-center rounded-full aria-pressed:bg-accent aria-pressed:ring-4 aria-pressed:ring-accent/40 focus-visible:ring-4 focus-visible:ring-blue-700";
      const disc = document.createElement("span");
      disc.className = cluster
        ? "grid size-10 place-items-center rounded-full border-2 border-card bg-accent text-base font-bold text-foreground shadow-lg"
        : "vinyl size-8 rounded-full border-2 border-card shadow-lg";
      if (cluster) disc.textContent = String(count);
      button.append(disc);
      button.setAttribute("aria-label", cluster ? count + " shops together" : label(index));
      button.onclick = event => {
        event.stopPropagation();
        if (cluster) void expand(source, id, count, center, button).catch(error);
        else select([index], button);
      };
      const marker = new Marker({ element: button }).setLngLat(center).addTo(map);
      if (!cluster) button.setAttribute("aria-pressed", String(selected === index));
      markers.set(key, marker);
    }
    for (const [key, marker] of markers) {
      if (!visible.has(key)) {
        marker.remove();
        markers.delete(key);
      }
    }
  }

  map.once("load", () => {
    map.addSource(sourceId, { type: "geojson", data: points, cluster: true,
      clusterRadius: 52, clusterMaxZoom: maxZoom, maxzoom: maxZoom + 1 });
    map.addLayer({ id: sourceId, source: sourceId, type: "circle", paint: { "circle-opacity": 0 } });
    map.on("render", sync);
    ready();
  });

  return {
    update(data: Points, camera?: Camera) {
      revision++;
      points = data;
      selected = undefined;
      markers.forEach(marker => marker.remove());
      markers.clear();
      map.getSource<GeoJSONSource>(sourceId)?.setData(points);
      if (camera) map.jumpTo(camera);
      else fit();
    },
    fit,
    highlight(index?: number, origin?: HTMLElement | null) {
      selected = index;
      for (const [key, marker] of markers) {
        const el = marker.getElement();
        if (key.startsWith("p")) el.setAttribute("aria-pressed", String(key === "p" + index));
        else if (origin === el && index !== undefined) el.setAttribute("aria-pressed", "true");
        else el.removeAttribute("aria-pressed");
      }
    },
    reveal(center: Position, panel: HTMLElement) {
      const mobile = window.matchMedia("(max-width: 767px)").matches;
      const offset: Position = mobile ? [0, -panel.offsetHeight / 2] : [panel.offsetWidth / 2, 0];
      map.easeTo({ center, offset, duration: 250 });
    },
    camera(): Camera { return { center: map.getCenter().toArray(), zoom: map.getZoom() }; },
    remove() {
      disposed = true;
      revision++;
      markers.forEach(marker => marker.remove());
      map.remove();
    },
  };
}
