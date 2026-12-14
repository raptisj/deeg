import { and, eq } from "drizzle-orm";
import { aiCredentials, aiUsage, bookmarks, scans, userSettings } from "../../db/schema/app";

type PersonalRecord = typeof scans | typeof bookmarks | typeof aiCredentials | typeof aiUsage;
type Owner = { id: string };

// Pass only the user returned by requireUser(), never an owner from request data.
export function ownedBy(user: Owner) {
  return {
    settings: eq(userSettings.userId, user.id),
    record: (table: PersonalRecord, id: string) =>
      and(eq(table.userId, user.id), eq(table.id, id)),
  };
}
