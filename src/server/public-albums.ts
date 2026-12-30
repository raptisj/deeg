import "server-only";

export function publicAlbumsEnabled() {
  return process.env.PUBLIC_DISCOVER_ENABLED === "true" && process.env.PUBLIC_ALBUMS_ENABLED === "true";
}
