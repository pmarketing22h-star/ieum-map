import assert from "assert";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

async function main() {
  // Isolate file store away from the repo data/rooms.json.
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "ieum-host-delete-"));
  const prevCwd = process.cwd();
  process.chdir(tmpRoot);
  // Ensure no Supabase env so repository uses FileRoomRepository.
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.VERCEL;

  const { FileRoomRepository } = await import("../src/lib/rooms/file-repository");
  const { MemoryRoomRepository } = await import(
    "../src/lib/rooms/memory-repository"
  );
  const { isMissingHostTokenHashColumnError } = await import(
    "../src/lib/rooms/host-token-schema"
  );
  const {
    generateHostToken,
    hashHostToken,
    verifyHostToken,
  } = await import("../src/lib/rooms/host-token-crypto");
  const { parseRoomCoverStoragePath, isAllowedCoverUrl } = await import(
    "../src/lib/rooms/cover-url"
  );
  const { toPublicRoom } = await import("../src/lib/rooms/types");

  // --- missing host_token_hash column detector (Preview schema lag) ---
  assert.ok(
    isMissingHostTokenHashColumnError({
      code: "PGRST204",
      message:
        "Could not find the 'host_token_hash' column of 'rooms' in the schema cache",
    }),
  );
  assert.ok(
    isMissingHostTokenHashColumnError({
      code: "42703",
      message: 'column "host_token_hash" of relation "rooms" does not exist',
    }),
  );
  assert.ok(
    !isMissingHostTokenHashColumnError({
      code: "42501",
      message: "permission denied for table rooms",
    }),
  );
  assert.ok(
    !isMissingHostTokenHashColumnError({
      message: "random failure mentioning host_token_hash without column code",
    }),
  );
  const { HOST_DELETE_SCHEMA_HINT } = await import(
    "../src/lib/rooms/host-token-schema"
  );
  assert.ok(HOST_DELETE_SCHEMA_HINT.includes("005_room_host_token.sql"));

  // --- token helpers ---
  const token = generateHostToken();
  assert.ok(token.length >= 32, "host token should be long");
  const hashed = hashHostToken(token);
  assert.equal(hashed.length, 64);
  assert.ok(verifyHostToken(token, hashed));
  assert.ok(!verifyHostToken("wrong-token", hashed));
  assert.ok(!verifyHostToken(token, null));

  // --- cover path parser ---
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  assert.equal(
    parseRoomCoverStoragePath(
      "https://example.supabase.co/storage/v1/object/public/room-covers/draft/a.webp",
    ),
    "draft/a.webp",
  );
  assert.equal(parseRoomCoverStoragePath("/covers/hongdae-wave.svg"), null);
  assert.ok(isAllowedCoverUrl("/covers/hongdae-wave.svg"));
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;

  // --- file repository create / delete auth ---
  const repo = new FileRoomRepository();
  const created = await repo.createRoom({
    name: "삭제테스트",
    topic: "토큰",
    category: "자유 주제",
    intro: "호스트 토큰 삭제 스모크",
    lat: 37.56,
    lng: 126.98,
    createdByNickname: "테스터",
  });

  assert.ok(created.hostToken);
  assert.equal(created.hostTokenOmitReason, undefined);
  assert.ok(!("hostToken" in created.room));
  assert.ok(!("hostTokenHash" in created.room));

  const listed = await repo.listRooms();
  const listedHit = listed.find((room) => room.id === created.room.id);
  assert.ok(listedHit);
  assert.ok(!("hostTokenHash" in (listedHit as object)));
  assert.ok(!("hostToken" in (listedHit as object)));

  const got = await repo.getRoom(created.room.id);
  assert.ok(got);
  assert.ok(!("hostTokenHash" in (got as object)));

  const noToken = await repo.deleteRoom(created.room.id, "");
  assert.equal(noToken.ok, false);
  if (!noToken.ok) assert.equal(noToken.reason, "forbidden");

  const wrong = await repo.deleteRoom(created.room.id, "not-the-token");
  assert.equal(wrong.ok, false);
  if (!wrong.ok) assert.equal(wrong.reason, "forbidden");

  // Room still exists after failed deletes
  assert.ok(await repo.getRoom(created.room.id));

  const ok = await repo.deleteRoom(created.room.id, created.hostToken);
  assert.equal(ok.ok, true);
  assert.equal(await repo.getRoom(created.room.id), null);

  // --- rooms without host_token_hash cannot be deleted ---
  const memory = new MemoryRoomRepository();
  const samples = await memory.listRooms();
  assert.ok(samples.length > 0);
  const sampleId = samples[0].id;
  const blocked = await memory.deleteRoom(sampleId, generateHostToken());
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.reason, "no_host_token");
  assert.ok(await memory.getRoom(sampleId), "sample room must remain");

  // public strip helper
  const stripped = toPublicRoom({
    ...created.room,
    hostTokenHash: "should-not-leak",
  });
  assert.ok(!("hostTokenHash" in stripped));

  // --- enter-session snapshot (soft-nav bootstrap) ---
  const { writeEnterRoom, readEnterRoom, clearEnterRoom } = await import(
    "../src/lib/rooms/enter-session"
  );
  // jsdom-less: enter-session no-ops without window — just ensure exports resolve.
  assert.equal(typeof writeEnterRoom, "function");
  assert.equal(typeof readEnterRoom, "function");
  assert.equal(typeof clearEnterRoom, "function");
  assert.equal(readEnterRoom("no-window"), null);

  // --- Phase 8.6.2 map tombstone: stale SSR cannot revive deleted pin ---
  const sessionMem = new Map<string, string>();
  const memoryStorage = (store: Map<string, string>): Storage =>
    ({
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: () => null,
      get length() {
        return store.size;
      },
    }) as Storage;
  (
    globalThis as unknown as {
      sessionStorage: Storage;
      window: { sessionStorage: Storage };
    }
  ).sessionStorage = memoryStorage(sessionMem);
  (globalThis as unknown as { window: { sessionStorage: Storage } }).window = {
    sessionStorage: (globalThis as unknown as { sessionStorage: Storage })
      .sessionStorage,
  };

  const {
    markRoomDeleted,
    mergeRoomLists,
    isRoomDeleted,
  } = await import("../src/lib/map/view-session");
  const staleServer = [
    {
      id: "gone-room",
      name: "삭제된방",
      topic: "t",
      category: "자유 주제" as const,
      intro: "i",
      lat: 37.5,
      lng: 127,
      createdAt: "2026-01-01T00:00:00.000Z",
      createdByNickname: "host",
      occupantCount: 0,
    },
  ];
  markRoomDeleted("gone-room");
  assert.ok(isRoomDeleted("gone-room"));
  const merged = mergeRoomLists(staleServer, []);
  assert.equal(merged.find((r) => r.id === "gone-room"), undefined);

  // --- Hybrid must not fake-delete via secondary on primary not_found ---
  const { HybridRoomRepository } = await import(
    "../src/lib/rooms/hybrid-repository"
  );
  let secondaryDeletes = 0;
  const primaryStub = {
    listRooms: async () => [],
    getRoom: async () => null,
    createRoom: async () => {
      throw new Error("unused");
    },
    deleteRoom: async () => ({ ok: false as const, reason: "not_found" as const }),
  };
  const secondaryStub = {
    listRooms: async () => [],
    getRoom: async () => null,
    createRoom: async () => {
      throw new Error("unused");
    },
    deleteRoom: async () => {
      secondaryDeletes += 1;
      return {
        ok: true as const,
        room: staleServer[0],
        coverUrl: null,
      };
    },
  };
  const hybrid = new HybridRoomRepository(primaryStub, secondaryStub);
  const hybridResult = await hybrid.deleteRoom("gone-room", "any-token");
  assert.equal(hybridResult.ok, false);
  if (!hybridResult.ok) assert.equal(hybridResult.reason, "not_found");
  assert.equal(secondaryDeletes, 0, "must not fall through on not_found");

  process.chdir(prevCwd);
  await fs.rm(tmpRoot, { recursive: true, force: true });
  console.log("smoke-host-room-delete: ok");
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
