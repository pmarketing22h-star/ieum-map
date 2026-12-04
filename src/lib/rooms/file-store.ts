import { promises as fs } from "fs";
import path from "path";
import { SAMPLE_ROOMS } from "./sample-rooms";
import type { StoredRoom } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const ROOMS_FILE = path.join(DATA_DIR, "rooms.json");

/** Vercel sets VERCEL=1; cwd (/var/task) is read-only — never mkdir/write there. */
export function canUseFileRoomStore(): boolean {
  return process.env.VERCEL !== "1";
}

async function seedRoomsFile(): Promise<StoredRoom[]> {
  const seed = structuredClone(SAMPLE_ROOMS).map((room) => ({
    ...room,
    hostTokenHash: null as string | null,
  }));
  if (!canUseFileRoomStore()) {
    return seed;
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(ROOMS_FILE, JSON.stringify(seed, null, 2), "utf8");
  return seed;
}

export async function readRoomsFile(): Promise<StoredRoom[]> {
  if (!canUseFileRoomStore()) {
    return structuredClone(SAMPLE_ROOMS).map((room) => ({
      ...room,
      hostTokenHash: null,
    }));
  }
  try {
    const raw = await fs.readFile(ROOMS_FILE, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return seedRoomsFile();
    }
    return parsed as StoredRoom[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return seedRoomsFile();
    }
    console.error("rooms.json read failed; reseeding", error);
    return seedRoomsFile();
  }
}

export async function writeRoomsFile(rooms: StoredRoom[]): Promise<void> {
  if (!canUseFileRoomStore()) {
    throw new Error(
      "File room store is unavailable on Vercel serverless (read-only filesystem).",
    );
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  const temp = `${ROOMS_FILE}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify(rooms, null, 2), "utf8");
  await fs.rename(temp, ROOMS_FILE);
}
