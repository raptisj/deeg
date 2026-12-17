import { useEffect, useState } from "react";

const minute = 60_000;
const hour = 60 * minute;

export function useLibraryClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 60_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  return now;
}

export function formatLibraryTime(
  timestamp: Date,
  now: Date,
  fallback: "date" | "datetime" = "datetime",
) {
  function absolute() {
    return fallback === "date" ? timestamp.toLocaleDateString() : timestamp.toLocaleString();
  }

  const age = now.getTime() - timestamp.getTime();
  if (age >= 24 * hour) return absolute();

  if (timestamp.toDateString() !== now.toDateString() && age > 0) {
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (timestamp.toDateString() !== yesterday.toDateString()) return absolute();

    const time = timestamp.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    return `yesterday at ${time.toLowerCase()}`;
  }

  if (age < minute) return "just now";
  const unit = age < hour ? "minute" : "hour";
  const count = Math.floor(age / (age < hour ? minute : hour));
  return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
}
