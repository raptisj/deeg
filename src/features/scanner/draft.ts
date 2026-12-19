import { z } from "zod";
import { shopLabel } from "@/lib/shops";
import { scanChoice, scanView } from "@/lib/scans";

export const lifetime = 24 * 60 * 60 * 1000;
const draft = z.object({
  shop: shopLabel.nullish(),
  owner: z.string().min(1),
  key: z.uuid(),
  blob: z.instanceof(Blob).refine(b => b.type === "image/jpeg" && b.size > 0),
  expires: z.int(),
  choice: scanChoice.optional(),
  scan: scanView.refine(s => s.status === "identifying" ||
    (s.status === "failed" && s.retry === "image")).optional(),
});
export type Photo = z.infer<typeof draft>;

const store = "covers";
const slot = "pending";

// Serialize reads and conditional writes across tabs. Close after each transaction
// so a background tab never holds the database open.
function change(update: (current?: Photo) => Photo | undefined): Promise<Photo | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("deeg-scanner", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(store);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(store, "readwrite");
        const covers = tx.objectStore(store);
        const read = covers.get(slot);
        let next: Photo | undefined;
        tx.oncomplete = () => resolve(next);
        tx.onabort = () => reject(tx.error);
        read.onsuccess = () => {
          const value = draft.safeParse(read.result).data;
          const now = Date.now();
          const current = value && value.expires > now && value.expires <= now + lifetime
            ? value : undefined;
          next = update(current);
          if (!next && read.result !== undefined) covers.delete(slot);
          else if (next !== current) covers.put(next, slot);
        };
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export function restorePhoto(owner: string, maxBytes: number) {
  return change(current => current?.owner === owner && current.blob.size <= maxBytes
    ? current : undefined);
}

export async function savePhoto(photo: Photo, initial = false) {
  try {
    const saved = await change(current =>
      initial || current?.key === photo.key ? photo : current);
    return saved?.key === photo.key;
  } catch {
    return false;
  }
}

export async function clearPhoto(key?: string) {
  try {
    await change(current => !key || current?.key === key ? undefined : current);
    return true;
  } catch {
    return false;
  }
}
