import { z } from "zod";
import { shopLabel } from "@/lib/shops";
import { scanChoice, scanView } from "@/lib/scans";

export const lifetime = 24 * 60 * 60 * 1000;
const jpeg = z.instanceof(Blob).refine(b => b.type === "image/jpeg" && b.size > 0);
const base = z.object({
  shop: shopLabel.nullish(),
  owner: z.string().min(1),
  key: z.uuid(),
  blob: jpeg.optional(),
  expires: z.int(),
  capturedAt: z.int().optional(), // Version 1 drafts have only expires.
  choice: scanChoice.optional(),
  scan: scanView.optional(),
});
// A pending album lookup can resume by scan ID without an uploadable photo.
const draft = base.refine(({ scan, blob }) => {
  if (!scan || scan.status === "identifying") return !!blob;
  if (scan.status === "failed") return scan.retry === "metadata" || (scan.retry === "image" && !!blob);
  return scan.status === "verifying" || scan.status === "needs_confirmation";
});
export type Photo = z.infer<typeof draft>;

const saved = base.extend({
  capturedAt: z.int(),
  earlierSuggestion: z.boolean().optional(),
  thumbnail: jpeg.refine(b => b.size <= 16384).optional(),
  version: z.uuid(),
  interrupted: z.boolean(),
  problem: z.enum(["INVALID_SHOP", "INVALID_IMAGE", "TOO_LARGE"]).optional(),
}).refine(item => item.expires === item.capturedAt + lifetime &&
  (!!item.blob || !!item.scan || item.problem === "INVALID_IMAGE" || item.problem === "TOO_LARGE") &&
  (!(item.interrupted || item.scan) || !!item.choice));
export type SavedCover = z.infer<typeof saved>;

const store = "covers";
const queue = "saved";
const slot = "pending";

// A blocked upgrade stalls every later open in the browser's connection queue.
// Share the pending open (including its rejection) until it actually finishes.
let opening: Promise<IDBDatabase> | undefined;
function database() {
  if (opening) return opening;
  const open = indexedDB.open("deeg-scanner", 2);
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    open.onblocked = () => reject(new Error("Storage blocked"));
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(store)) open.result.createObjectStore(store);
      open.result.createObjectStore(queue, { keyPath: ["owner", "key"] });
    };
    open.onerror = () => {
      opening = undefined;
      reject(open.error);
    };
    open.onsuccess = () => {
      opening = undefined;
      const db = open.result;
      resolve(db);
      // Let all current callers create their transactions, then release the connection.
      queueMicrotask(() => db.close());
    };
  });
  return opening;
}

async function transaction<T>(stores: string[], run: (tx: IDBTransaction, done: (value: T) => void) => void): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, "readwrite");
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error);
    run(tx, value => { result = value; });
  });
}

function valid(value: { expires: number }) {
  const now = Date.now();
  return value.expires > now && value.expires <= now + lifetime;
}

function change(update: (current?: Photo) => Photo | undefined) {
  return transaction<Photo | undefined>([store], (tx, done) => {
    const covers = tx.objectStore(store);
    const read = covers.get(slot);
    read.onsuccess = () => {
      const value = draft.safeParse(read.result).data;
      const current = value && valid(value) ? value : undefined;
      const next = update(current);
      if (!next && read.result !== undefined) covers.delete(slot);
      else if (next !== current) covers.put(next, slot);
      done(next);
    };
  });
}

export function restorePhoto(owner: string, maxBytes: number) {
  return change(current => current?.owner === owner && (!current.blob || current.blob.size <= maxBytes)
    ? current : undefined);
}

export async function savePhoto(photo: Photo, initial = false) {
  try {
    const saved = await change(current =>
      initial || (current?.key === photo.key && current.owner === photo.owner) ? photo : current);
    return saved?.key === photo.key && saved.owner === photo.owner;
  } catch {
    return null; // Storage unavailable. In-memory immediate scans can still proceed.
  }
}

// Only a move of this exact photo supersedes its on-screen preview. A different
// tab may replace the recovery slot without taking ownership of this photo.
export function isQueued({ owner, key }: Photo) {
  return transaction<boolean>([queue], (tx, done) => {
    const read = tx.objectStore(queue).getKey([owner, key]);
    read.onsuccess = () => done(read.result !== undefined);
  });
}

export async function clearPhoto(key?: string) {
  try {
    await change(current => !key || current?.key === key ? undefined : current);
    return true;
  } catch {
    return false;
  }
}

// Purge even other accounts' expired records without exposing them to the UI.
function visit(tx: IDBTransaction, finish: (items: SavedCover[]) => void) {
  const items: SavedCover[] = [];
  const read = tx.objectStore(queue).openCursor();
  read.onsuccess = () => {
    const cursor = read.result;
    if (!cursor) return finish(items);
    const item = saved.safeParse(cursor.value).data;
    if (item && valid(item)) items.push(item);
    else cursor.delete();
    cursor.continue();
  };
}

export function listCovers(owner: string) {
  return transaction<SavedCover[]>([queue], (tx, done) => visit(tx, items =>
    done(items.filter(item => item.owner === owner).sort((a, b) => a.capturedAt - b.capturedAt))));
}

export function movePhoto(photo: Photo, memoryOnly: boolean) {
  return transaction<"full" | "changed" | "saved">([store, queue], (tx, done) => {
    const covers = tx.objectStore(store);
    const read = covers.get(slot);
    read.onsuccess = () => {
      const pending = draft.safeParse(read.result).data;
      const same = pending?.owner === photo.owner && pending.key === photo.key;
      // The initial write may have failed (e.g. a blocked upgrade). A later
      // explicit save can use the live preview without deleting a newer draft.
      const current = same ? pending : memoryOnly ? photo : undefined;
      if (!current?.blob || current.scan || current.choice || !valid(current)) return done("changed");
      const size = current.blob.size;
      visit(tx, items => {
        const bytes = items.reduce((sum, item) => sum + (item.blob?.size ?? 0) + (item.thumbnail?.size ?? 0), size);
        if (items.length >= 20 || bytes > 25_000_000) return done("full");
        tx.objectStore(queue).add(saved.parse({
          ...current, capturedAt: current.capturedAt ?? current.expires - lifetime,
          version: crypto.randomUUID(), interrupted: false,
        }));
        if (same) covers.delete(slot);
        done("saved");
      });
    };
  });
}

// Compare-and-swap protects against stale review controls and sign-out during a request.
export function updateCover(item: SavedCover, patch: Partial<SavedCover> | null) {
  return transaction<SavedCover | null>([queue], (tx, done) => {
    const items = tx.objectStore(queue);
    const key = [item.owner, item.key];
    const read = items.get(key);
    read.onsuccess = () => {
      const current = saved.safeParse(read.result).data;
      if (!current || current.version !== item.version || !valid(current)) return tx.abort();
      const next = patch && saved.parse({ ...current, ...patch, version: crypto.randomUUID() });
      if (next) items.put(next);
      else items.delete(key);
      done(next);
    };
  });
}

export function hasSavedCovers() {
  return transaction<boolean>([queue], (tx, done) => visit(tx, items => done(items.length > 0)));
}

export function clearScanner() {
  return transaction<void>([store, queue], (tx, done) => {
    tx.objectStore(store).clear();
    tx.objectStore(queue).clear();
    done();
  });
}
