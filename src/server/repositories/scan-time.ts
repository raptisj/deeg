import { sql } from "drizzle-orm";
import { scans } from "../../db/schema/app";

// Only standalone searches carry this marker. Manual corrections to photos remain scans.
export const manualSearch = sql<boolean>`(${scans.candidates}->>'source' is not distinct from 'catalogue')`;

export const scanTime = sql<Date>`coalesce(${scans.capturedAt}, ${scans.scannedAt})`.mapWith(scans.scannedAt);

// When grouping by branch, use the ID from the same row as the latest time.
export const latestScanId = sql<string>`(array_agg(${scans.id} order by ${scanTime} desc, ${scans.id} desc))[1]`;
