import { and, eq } from "drizzle-orm";
import { aiCredentials, aiUsage, albumInsights, libraryItems, scans, userSettings } from "../../db/schema/app";

type PersonalRecord = typeof scans | typeof libraryItems | typeof aiCredentials | typeof aiUsage;
type Owner = { id: string };

// Pass only the user returned by requireUser(), never an owner from request data.
export function ownedBy(user: Owner) {
  return {
    insights: eq(albumInsights.userId, user.id),
    library: eq(libraryItems.userId, user.id),
    scans: eq(scans.userId, user.id),
    settings: eq(userSettings.userId, user.id),
    record: (table: PersonalRecord, id: string) =>
      and(eq(table.userId, user.id), eq(table.id, id)),
  };
}
