import assert from "assert";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";

async function main() {
  const { isAllowedCoverUrl } = await import("../src/lib/rooms/cover-url");
  const { parseCreateRoomBody } = await import("../src/lib/rooms/validate");
  const { SAMPLE_ROOMS } = await import("../src/lib/rooms/sample-rooms");
  const {
    COVER_PICK_MAX_BYTES,
    COVER_UPLOAD_MAX_BYTES,
    isCoverMime,
  } = await import("../src/lib/supabase/storage");

  assert.ok(isAllowedCoverUrl("/covers/hongdae-wave.svg"));
  assert.ok(
    isAllowedCoverUrl(
      "https://example.supabase.co/storage/v1/object/public/room-covers/draft/a.webp",
    ),
  );
  assert.ok(
    !isAllowedCoverUrl("javascript:alert(1)"),
    "reject javascript URLs",
  );
  assert.ok(!isAllowedCoverUrl("https://evil.example/x.png"), "reject foreign host");
  assert.ok(!isAllowedCoverUrl("/covers/../secret"), "reject path traversal");

  assert.ok(isCoverMime("image/jpeg"));
  assert.ok(isCoverMime("image/png"));
  assert.ok(isCoverMime("image/webp"));
  assert.ok(!isCoverMime("image/gif"));
  assert.ok(COVER_PICK_MAX_BYTES === 3 * 1024 * 1024);
  assert.ok(COVER_UPLOAD_MAX_BYTES === 500 * 1024);

  const ok = parseCreateRoomBody({
    name: "테스트방",
    topic: "한줄",
    category: "자유 주제",
    intro: "소개입니다",
    lat: 37.56,
    lng: 126.98,
    coverUrl:
      "https://example.supabase.co/storage/v1/object/public/room-covers/draft/x.jpg",
  });
  assert.ok(!("error" in ok));
  if (!("error" in ok)) {
    assert.equal(
      ok.coverUrl,
      "https://example.supabase.co/storage/v1/object/public/room-covers/draft/x.jpg",
    );
  }

  const noCover = parseCreateRoomBody({
    name: "테스트방",
    topic: "한줄",
    category: "자유 주제",
    intro: "소개입니다",
    lat: 37.56,
    lng: 126.98,
  });
  assert.ok(!("error" in noCover));
  if (!("error" in noCover)) {
    assert.equal(noCover.coverUrl, null);
  }

  const bad = parseCreateRoomBody({
    name: "테스트방",
    topic: "한줄",
    category: "자유 주제",
    intro: "소개입니다",
    lat: 37.56,
    lng: 126.98,
    coverUrl: "https://cdn.evil/img.png",
  });
  assert.ok("error" in bad);

  const withDemo = SAMPLE_ROOMS.find((r) => r.id === "hongdae-wave");
  const without = SAMPLE_ROOMS.find((r) => r.id === "gangnam-runway");
  assert.ok(withDemo?.coverUrl?.startsWith("/covers/"));
  assert.equal(without?.coverUrl ?? null, null);

  console.log("smoke-room-cover: ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
