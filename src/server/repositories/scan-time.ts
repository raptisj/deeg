import { sql } from "drizzle-orm";
import { scans } from "../../db/schema/app";

export const scanTime = sql<Date>`coalesce(${scans.capturedAt}, ${scans.scannedAt})`.mapWith(scans.scannedAt);

// When grouping by branch, use the ID from the same row as the latest time.
export const latestScanId = sql<string>`(array_agg(${scans.id} order by ${scanTime} desc, ${scans.id} desc))[1]`;
