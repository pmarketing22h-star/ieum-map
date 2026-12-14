import assert from "assert";

async function main() {
  process.env.VERCEL = "1";

  const { canUseFileRoomStore, readRoomsFile, writeRoomsFile } = await import(
    "../src/lib/rooms/file-store"
  );
  const { MemoryRoomRepository } = await import(
    "../src/lib/rooms/memory-repository"
  );
  const { HybridRoomRepository } = await import(
    "../src/lib/rooms/hybrid-repository"
  );

  assert.strictEqual(canUseFileRoomStore(), false, "Vercel must disable file store");

  const rooms = await readRoomsFile();
  assert.ok(Array.isArray(rooms) && rooms.length > 0, "memory seed rooms");

  let writeThrew = false;
  try {
    await writeRoomsFile(rooms);
  } catch (e) {
    writeThrew = true;
    assert.match(String((e as Error).message), /unavailable on Vercel/i);
  }
  assert.ok(writeThrew, "writeRoomsFile must throw on Vercel");

  const mem = new MemoryRoomRepository();
  const listed = await mem.listRooms();
  assert.ok(listed.length > 0);
  assert.ok(await mem.getRoom(listed[0].id));

  let createThrew = false;
  try {
    await mem.createRoom({
      name: "x",
      topic: "y",
      category: "자유 주제",
      intro: "z",
      lat: 1,
      lng: 2,
    });
  } catch {
    createThrew = true;
  }
  assert.ok(createThrew, "memory create must refuse durable write");

  const boom = {
    listRooms: async () => {
      throw new Error("primary down");
    },
    getRoom: async () => {
      throw new Error("primary down");
    },
    createRoom: async () => {
      throw new Error("primary down");
    },
    deleteRoom: async () => {
      throw new Error("primary down");
    },
  };

  const hybrid = new HybridRoomRepository(boom as never, mem);
  const soft = await hybrid.listRooms();
  assert.ok(soft.length > 0, "hybrid falls back without throwing");
  assert.strictEqual(await hybrid.getRoom("no-such-room"), null);

  let createRethrewPrimary = false;
  try {
    await hybrid.createRoom({
      name: "x",
      topic: "y",
      category: "자유 주제",
      intro: "z",
      lat: 1,
      lng: 2,
    });
  } catch (error) {
    createRethrewPrimary = true;
    assert.match(String((error as Error).message), /primary down/);
  }
  assert.ok(
    createRethrewPrimary,
    "hybrid create must rethrow primary when Memory fallback refuses",
  );

  const hybridEmpty = new HybridRoomRepository(boom as never, boom as never);
  assert.deepStrictEqual(await hybridEmpty.listRooms(), []);

  console.log("SMOKE_OK vercel file-store + hybrid soft fallback");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
