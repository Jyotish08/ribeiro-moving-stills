import { useSyncExternalStore } from "react";
import { type Artwork } from "./artworks";
import { slugify } from "./artworkStore";
import { idbDelete, idbGet, idbSet, isIndexedDBAvailable, requestPersistentStorage, withStorageLock } from "@/lib/db";
import { IDB_ROOMS_KEY, reconcileOrphanedMediaLocked } from "@/lib/mediaGc";

export interface Room {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  introAudioUrl?: string;
  introDurationSec?: number;
  artworkIds: string[];
  blindMode?: boolean;
  createdAt: string;
}

export type NewRoomInput = Omit<Room, "id" | "slug" | "createdAt">;

const isBrowser = typeof window !== "undefined";

/** Reorder an item in `ids` from `fromIndex` to `toIndex` without mutating the input. */
export function reorderArtworkIds(ids: string[], fromIndex: number, toIndex: number): string[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= ids.length ||
    toIndex >= ids.length ||
    fromIndex === toIndex
  ) {
    return [...ids];
  }
  const next = [...ids];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/** Move an artwork id one step up or down in the room sequence. */
export function moveArtworkId(ids: string[], id: string, direction: "up" | "down"): string[] {
  const index = ids.indexOf(id);
  if (index === -1) return [...ids];
  const target = direction === "up" ? index - 1 : index + 1;
  return reorderArtworkIds(ids, index, target);
}

/** Resolve a room's curated artworks in exact `artworkIds` order, skipping missing ones. */
export function resolveRoomArtworks(room: Pick<Room, "artworkIds">, allArtworks: Artwork[]): Artwork[] {
  const byId = new Map(allArtworks.map((a) => [a.id, a]));
  const result: Artwork[] = [];
  for (const id of room.artworkIds) {
    const found = byId.get(id);
    if (found) result.push(found);
  }
  return result;
}

/** Rooms require a title and 3 to 5 curated pieces. */
export function canCreateRoom(input: Pick<NewRoomInput, "title" | "artworkIds">): boolean {
  return Boolean(input.title.trim()) && input.artworkIds.length >= 3 && input.artworkIds.length <= 5;
}

// ---------- IndexedDB-backed store ----------

let rooms: Room[] = [];
let ready = !isBrowser;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

async function readStoredRooms(): Promise<Room[]> {
  if (!isIndexedDBAvailable()) return rooms;
  const stored = await idbGet<Room[]>(IDB_ROOMS_KEY);
  return Array.isArray(stored) ? stored : [];
}

async function hydrateRooms() {
  await withStorageLock(async () => {
    try {
      rooms = await readStoredRooms();
    } catch {
      /* fallback to empty in-memory list */
    }
    ready = true;
    notify();
  });
}

const hydrated: Promise<void> = isBrowser ? hydrateRooms() : Promise.resolve();

async function persistRooms(next: Room[]) {
  if (!isIndexedDBAvailable()) return;
  if (next.length === 0) await idbDelete(IDB_ROOMS_KEY);
  else await idbSet(IDB_ROOMS_KEY, next);
}

export async function createRoom(input: NewRoomInput): Promise<Room> {
  await hydrated;
  if (!canCreateRoom(input)) {
    throw new Error("Give the room a title and pick between 3 and 5 pieces.");
  }
  return withStorageLock(async () => {
    const latest = await readStoredRooms();
    const base = slugify(input.title.trim());
    const taken = new Set(latest.map((r) => r.slug));
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;

    const room: Room = {
      ...input,
      id: `rm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      slug,
      title: input.title.trim(),
      subtitle: input.subtitle.trim(),
      createdAt: new Date().toISOString(),
    };
    const next = [room, ...latest];
    await persistRooms(next);
    rooms = next;
    notify();
    requestPersistentStorage();
    return room;
  });
}

export async function deleteRoom(id: string): Promise<void> {
  await hydrated;
  await withStorageLock(async () => {
    const latest = await readStoredRooms();
    const target = latest.find((r) => r.id === id);
    const next = latest.filter((r) => r.id !== id);
    await persistRooms(next);
    rooms = next;
    notify();
    if (target?.introAudioUrl) {
      await reconcileOrphanedMediaLocked().catch(() => {});
    }
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useRooms(): Room[] {
  return useSyncExternalStore(subscribe, () => rooms);
}

export function useRoom(slug: string | undefined): Room | undefined {
  const all = useRooms();
  return all.find((r) => r.slug === slug);
}

export function useRoomsReady(): boolean {
  return useSyncExternalStore(subscribe, () => ready);
}
