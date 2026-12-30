import { canonical, discover } from "./data";
import { DirectoryPage, DiscoverHub } from "./view";

export async function generateMetadata() {
  if (!(await discover()).enabled) return { title: "Discover" };
  return {
    title: "Discover record shops",
    description: "Explore record shops by city and neighbourhood. Find addresses, directions and shop links.",
    alternates: { canonical: canonical("/discover") },
  };
}

export default function Discover() {
  return process.env.PUBLIC_DISCOVER_ENABLED === "true" ? <DiscoverHub /> : <DirectoryPage />;
}
