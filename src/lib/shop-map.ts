import type { PublicBranch } from "./shops";

export type Position = [longitude: number, latitude: number];
export type Camera = { center: Position; zoom: number };

export function directions({ address, city, country }: PublicBranch) {
  return "https://www.google.com/maps/dir/?" + new URLSearchParams({
    api: "1", destination: [address, city, country].join(", "),
  });
}

// Keep branch details in React. The worker only needs an index and coordinates.
export function shopPoints(branches: PublicBranch[]) {
  const seen = new Set<string>();
  const features = branches.flatMap(({ slug, location }, index) => {
    if (!location || seen.has(slug)) return [];
    seen.add(slug);
    const coordinates: Position = [location.longitude, location.latitude];
    return [{
      type: "Feature" as const, properties: { index },
      geometry: { type: "Point" as const, coordinates },
    }];
  });
  return { type: "FeatureCollection" as const, features };
}

export type Points = ReturnType<typeof shopPoints>;

export function shopBounds({ features }: Points): [Position, Position] | null {
  if (!features.length) return null;
  let west = 180, east = -180, south = 90, north = -90;
  for (const { geometry: { coordinates: [x, y] } } of features) {
    west = Math.min(west, x);
    east = Math.max(east, x);
    south = Math.min(south, y);
    north = Math.max(north, y);
  }
  return [[west, south], [east, north]];
}
