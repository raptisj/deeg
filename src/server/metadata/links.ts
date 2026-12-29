import { text } from "../../lib/metadata";

export function listeningLinks(group: { artist: string; title: string }) {
  const artist = text.parse(group.artist);
  const title = text.parse(group.title);
  const query = encodeURIComponent(artist + " " + title);
  const destinations = {
    spotify: "https://open.spotify.com/search/" + query,
    youtube: "https://www.youtube.com/results?search_query=" + query,
    bandcamp: "https://bandcamp.com/search?q=" + query,
  };
  return (["spotify", "youtube", "bandcamp"] as const).map((platform) => ({
    platform, url: destinations[platform], linkType: "search" as const, source: "generated",
  }));
}
