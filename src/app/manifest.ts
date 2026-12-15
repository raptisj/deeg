import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "deeg",
    short_name: "deeg",
    description: "Discover music through album covers.",
    lang: "en",
    start_url: "/discover",
    scope: "/",
    display: "standalone",
    background_color: "#f8f7f2",
    theme_color: "#ff714b",
    icons: [
      { src: "/icons/record-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/record-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/record-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
