import { promises as fs } from "fs";
import path from "path";
import { SAMPLE_ROOMS } from "./sample-rooms";
import type { Room } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const ROOMS_FILE = path.join(DATA_DIR, "rooms.json");

async function seedRoomsFile(): Promise<Room[]> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const seed = structuredClone(SAMPLE_ROOMS);
  await fs.writeFile(ROOMS_FILE, JSON.stringify(seed, null, 2), "utf8");
  return seed;
}

export async function readRoomsFile(): Promise<Room[]> {
  try {
    const raw = await fs.readFile(ROOMS_FILE, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return seedRoomsFile();
    }
    return parsed as Room[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return seedRoomsFile();
    }
    console.error("rooms.json read failed; reseeding", error);
    return seedRoomsFile();
  }
}

export async function writeRoomsFile(rooms: Room[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const temp = `${ROOMS_FILE}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify(rooms, null, 2), "utf8");
  await fs.rename(temp, ROOMS_FILE);
}
