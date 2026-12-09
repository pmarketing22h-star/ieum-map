import * as Phaser from "phaser";
import { isPixelAvatarConfig } from "@/lib/avatar/random";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import type { GuestIdentity } from "@/lib/guest/identity";
import type {
  Facing,
  LocalPose,
  PeerPose,
  RoomSyncChannel,
  RoomSyncEvent,
} from "@/lib/realtime/types";
import { ROOM_SPAWN_CENTER } from "@/lib/realtime/spawn";
import { notePixelRoomSceneCreate } from "./lifecycle-stats";
import {
  ensurePixelAvatarTexture,
  guestPaletteTextureKey,
} from "./pixel-avatar-texture";
import { registerRoomTextures } from "./textures";

export const ROOM_WIDTH = 640;
export const ROOM_HEIGHT = 400;

/** Match prior guest sprite on-screen size (~32×48). */
const PIXEL_AVATAR_SCALE = 1.5;
const PALETTE_AVATAR_SCALE = 2;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export interface PixelRoomSceneData {
  identity: GuestIdentity;
  channel: RoomSyncChannel;
  spawn?: LocalPose;
  onOccupancy?: (count: number) => void;
}

interface RemoteActor {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  targetX: number;
  targetY: number;
  facing: Facing;
  textureKey: string;
}

export class PixelRoomScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private playerLabel!: Phaser.GameObjects.Text;
  private cursors!: {
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
  };
  private wasd!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private walls!: Phaser.Physics.Arcade.StaticGroup;
  private identity!: GuestIdentity;
  private channel!: RoomSyncChannel;
  private spawnPose: LocalPose = {
    x: ROOM_SPAWN_CENTER.x,
    y: ROOM_SPAWN_CENTER.y,
    facing: 1,
  };
  private onOccupancy?: (count: number) => void;
  private remotes = new Map<string, RemoteActor>();
  private unsub: (() => void) | null = null;
  private facing: Facing = 1;

  constructor() {
    super("PixelRoomScene");
  }

  init(data: PixelRoomSceneData) {
    this.identity = data?.identity;
    this.channel = data?.channel;
    this.spawnPose = data?.spawn ?? {
      x: ROOM_SPAWN_CENTER.x,
      y: ROOM_SPAWN_CENTER.y,
      facing: 1,
    };
    this.onOccupancy = data?.onOccupancy;
    this.remotes.clear();
    this.unsub = null;
    this.facing = this.spawnPose.facing;
  }

  create() {
    if (!this.identity?.avatarId || !this.channel) {
      console.error("PixelRoomScene missing identity/channel", this.identity);
      return;
    }
    const createN = notePixelRoomSceneCreate();
    if (process.env.NODE_ENV !== "production") {
      console.info(`[ieum-phaser] Scene create #${createN}`);
    }
    registerRoomTextures(this);
    this.cameras.main.setBackgroundColor("#fff8ea");
    this.physics.world.setBounds(16, 56, ROOM_WIDTH - 32, ROOM_HEIGHT - 72);

    this.drawRoom();
    this.walls = this.physics.add.staticGroup();
    this.addFurnitureColliders();

    const spawn = this.spawnPose;
    const fallbackKey = guestPaletteTextureKey(this.identity.avatarId);
    this.player = this.physics.add.sprite(spawn.x, spawn.y, fallbackKey);
    this.player.setCollideWorldBounds(true);
    this.player.setDepth(10);
    this.player.setScale(PALETTE_AVATAR_SCALE);
    const playerBody = this.player.body as Phaser.Physics.Arcade.Body;
    playerBody.setSize(10, 8).setOffset(3, 14);

    const selfAvatar = this.resolveAvatar(this.identity.avatar);
    if (selfAvatar) {
      void this.applyPixelTexture(this.player, selfAvatar, true);
    }

    this.playerLabel = this.add
      .text(spawn.x, spawn.y - 28, this.identity.nickname, {
        fontFamily: "monospace",
        fontSize: "10px",
        color: "#1e3a2f",
        backgroundColor: "#fff8eacc",
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(11);

    this.physics.add.collider(this.player, this.walls);

    if (this.input.keyboard) {
      // enableCapture=false so chat/IME keep receiving WASD/arrows/space.
      this.cursors = this.input.keyboard.addKeys(
        {
          up: Phaser.Input.Keyboard.KeyCodes.UP,
          down: Phaser.Input.Keyboard.KeyCodes.DOWN,
          left: Phaser.Input.Keyboard.KeyCodes.LEFT,
          right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
        },
        false,
      ) as typeof this.cursors;
      this.wasd = this.input.keyboard.addKeys(
        {
          W: Phaser.Input.Keyboard.KeyCodes.W,
          A: Phaser.Input.Keyboard.KeyCodes.A,
          S: Phaser.Input.Keyboard.KeyCodes.S,
          D: Phaser.Input.Keyboard.KeyCodes.D,
        },
        false,
      ) as typeof this.wasd;
      this.input.keyboard.clearCaptures();
    }

    this.add
      .text(16, ROOM_HEIGHT - 18, "WASD / ←↑↓→ · COZY LOUNGE", {
        fontFamily: "monospace",
        fontSize: "10px",
        color: "#4f7354",
      })
      .setDepth(20)
      .setAlpha(0.85);

    this.unsub = this.channel.subscribe((event) => this.onSyncEvent(event));
    // Do not force occupancy=1 here — subscribe may replay a snapshot with peers.

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsub?.();
      this.unsub = null;
    });
  }

  update() {
    if (!this.player?.body || !this.cursors || !this.wasd) return;

    const typing = isTypingTarget(document.activeElement);
    if (typing) {
      this.player.setVelocity(0, 0);
    } else {
      const speed = 140;
      let vx = 0;
      let vy = 0;
      if (this.cursors.left.isDown || this.wasd.A.isDown) vx -= 1;
      if (this.cursors.right.isDown || this.wasd.D.isDown) vx += 1;
      if (this.cursors.up.isDown || this.wasd.W.isDown) vy -= 1;
      if (this.cursors.down.isDown || this.wasd.S.isDown) vy += 1;

      if (vx !== 0 && vy !== 0) {
        const inv = Math.SQRT1_2;
        vx *= inv;
        vy *= inv;
      }

      this.player.setVelocity(vx * speed, vy * speed);
      if (vx < 0) this.facing = -1;
      if (vx > 0) this.facing = 1;
    }

    this.player.setFlipX(this.facing < 0);
    this.playerLabel.setPosition(this.player.x, this.player.y - 28);

    if (!typing) {
      this.channel.publishMove({
        x: this.player.x,
        y: this.player.y,
        facing: this.facing,
      });
    }

    for (const remote of this.remotes.values()) {
      remote.sprite.x = Phaser.Math.Linear(
        remote.sprite.x,
        remote.targetX,
        0.28,
      );
      remote.sprite.y = Phaser.Math.Linear(
        remote.sprite.y,
        remote.targetY,
        0.28,
      );
      remote.sprite.setFlipX(remote.facing < 0);
      remote.label.setPosition(remote.sprite.x, remote.sprite.y - 26);
    }
  }

  private resolveAvatar(
    value: PixelAvatarConfig | null | undefined,
  ): PixelAvatarConfig | null {
    return value && isPixelAvatarConfig(value) ? value : null;
  }

  private async applyPixelTexture(
    sprite: Phaser.GameObjects.Sprite,
    config: PixelAvatarConfig,
    isPlayer: boolean,
  ): Promise<string | null> {
    try {
      const key = await ensurePixelAvatarTexture(this, config);
      if (!sprite.active) return null;
      sprite.setTexture(key);
      sprite.setScale(PIXEL_AVATAR_SCALE);
      if (isPlayer) {
        const body = sprite.body as Phaser.Physics.Arcade.Body | null;
        body?.setSize(14, 10).setOffset(9, 20);
      }
      return key;
    } catch (err) {
      console.warn("[ieum-phaser] pixel avatar texture failed", err);
      return null;
    }
  }

  private onSyncEvent(event: RoomSyncEvent) {
    if (event.type === "snapshot") {
      const live = new Set(event.peers.map((peer) => peer.sessionId));
      for (const id of [...this.remotes.keys()]) {
        if (!live.has(id)) this.removeRemote(id);
      }
      event.peers.forEach((peer) => this.upsertRemote(peer));
      this.onOccupancy?.(event.occupancy);
      return;
    }
    if (event.type === "peer_join" || event.type === "peer_move") {
      this.upsertRemote(event.peer);
      this.onOccupancy?.(event.occupancy);
      return;
    }
    if (event.type === "peer_leave") {
      this.removeRemote(event.sessionId);
      this.onOccupancy?.(event.occupancy);
    }
  }

  private upsertRemote(peer: PeerPose) {
    if (peer.sessionId === this.identity.sessionId) return;
    const existing = this.remotes.get(peer.sessionId);
    const pixel = this.resolveAvatar(peer.avatar);
    if (existing) {
      existing.targetX = peer.x;
      existing.targetY = peer.y;
      existing.facing = peer.facing;
      existing.label.setText(peer.nickname);
      if (pixel) {
        void this.applyPixelTexture(existing.sprite, pixel, false).then(
          (key) => {
            if (key) existing.textureKey = key;
          },
        );
      }
      return;
    }

    const paletteKey = this.textures.exists(
      guestPaletteTextureKey(peer.avatarId),
    )
      ? guestPaletteTextureKey(peer.avatarId)
      : guestPaletteTextureKey("mint");
    const sprite = this.add.sprite(peer.x, peer.y, paletteKey);
    sprite.setScale(PALETTE_AVATAR_SCALE);
    sprite.setDepth(8);
    sprite.setFlipX(peer.facing < 0);

    const label = this.add
      .text(peer.x, peer.y - 26, peer.nickname, {
        fontFamily: "monospace",
        fontSize: "9px",
        color: "#3d5c4a",
        backgroundColor: "#fff8eacc",
        padding: { x: 3, y: 1 },
      })
      .setOrigin(0.5)
      .setDepth(9);

    const remote: RemoteActor = {
      sprite,
      label,
      targetX: peer.x,
      targetY: peer.y,
      facing: peer.facing,
      textureKey: paletteKey,
    };
    this.remotes.set(peer.sessionId, remote);

    if (pixel) {
      void this.applyPixelTexture(sprite, pixel, false).then((key) => {
        if (key) remote.textureKey = key;
      });
    }
  }

  private removeRemote(sessionId: string) {
    const remote = this.remotes.get(sessionId);
    if (!remote) return;
    remote.sprite.destroy();
    remote.label.destroy();
    this.remotes.delete(sessionId);
  }

  private drawRoom() {
    // Wood floor — open center for movement
    for (let y = 56; y < ROOM_HEIGHT - 16; y += 32) {
      for (let x = 16; x < ROOM_WIDTH - 16; x += 32) {
        this.add.image(x + 16, y + 16, "floor").setDepth(0);
      }
    }

    // Cream walls
    for (let x = 16; x < ROOM_WIDTH - 16; x += 32) {
      this.add.image(x + 16, 40, "wall").setDepth(1);
    }

    // Windows along the back wall
    this.add.image(160, 40, "window").setDepth(2).setScale(1.15);
    this.add.image(ROOM_WIDTH - 160, 40, "window").setDepth(2).setScale(1.15);

    // Center rug (decorative only — no collider)
    this.add.image(ROOM_WIDTH / 2, 230, "rug").setDepth(1).setScale(1.45);

    // Soft plaque — cozy, not neon
    this.add
      .text(ROOM_WIDTH / 2, 86, "COZY LOUNGE", {
        fontFamily: "monospace",
        fontSize: "11px",
        color: "#4f7354",
        backgroundColor: "#fff8eadd",
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(3);
  }

  /**
   * Furniture along walls — short collision feet so avatars aren't trapped.
   * Spawn center (~320,240) stays clear.
   */
  private addFurnitureColliders() {
    const sofa = this.walls
      .create(110, 155, "sofa")
      .setScale(1.15)
      .refreshBody() as Phaser.Physics.Arcade.Sprite;
    (sofa.body as Phaser.Physics.Arcade.StaticBody)
      .setSize(sofa.displayWidth * 0.85, sofa.displayHeight * 0.35)
      .setOffset(6, 22);

    const table = this.walls
      .create(ROOM_WIDTH - 120, 210, "table")
      .setScale(1.2)
      .refreshBody() as Phaser.Physics.Arcade.Sprite;
    (table.body as Phaser.Physics.Arcade.StaticBody)
      .setSize(table.displayWidth * 0.85, table.displayHeight * 0.32)
      .setOffset(4, 18);

    // Chairs beside table — thin footprints
    const chairL = this.walls
      .create(ROOM_WIDTH - 170, 230, "chair")
      .setScale(1.2)
      .refreshBody() as Phaser.Physics.Arcade.Sprite;
    (chairL.body as Phaser.Physics.Arcade.StaticBody)
      .setSize(chairL.displayWidth * 0.7, chairL.displayHeight * 0.28)
      .setOffset(4, 18);

    const chairR = this.walls
      .create(ROOM_WIDTH - 70, 230, "chair")
      .setScale(1.2)
      .refreshBody() as Phaser.Physics.Arcade.Sprite;
    (chairR.body as Phaser.Physics.Arcade.StaticBody)
      .setSize(chairR.displayWidth * 0.7, chairR.displayHeight * 0.28)
      .setOffset(4, 18);

    // Bookshelf against left wall — base collision only
    const shelf = this.walls
      .create(55, 130, "bookshelf")
      .setScale(1.15)
      .refreshBody() as Phaser.Physics.Arcade.Sprite;
    (shelf.body as Phaser.Physics.Arcade.StaticBody)
      .setSize(shelf.displayWidth * 0.8, shelf.displayHeight * 0.22)
      .setOffset(4, shelf.displayHeight * 0.7);

    const plantA = this.walls
      .create(70, 280, "plant")
      .setScale(1.35)
      .refreshBody() as Phaser.Physics.Arcade.Sprite;
    (plantA.body as Phaser.Physics.Arcade.StaticBody)
      .setSize(plantA.displayWidth * 0.55, plantA.displayHeight * 0.28)
      .setOffset(6, 20);

    const plantB = this.walls
      .create(ROOM_WIDTH - 55, 130, "plant")
      .setScale(1.35)
      .refreshBody() as Phaser.Physics.Arcade.Sprite;
    (plantB.body as Phaser.Physics.Arcade.StaticBody)
      .setSize(plantB.displayWidth * 0.55, plantB.displayHeight * 0.28)
      .setOffset(6, 20);
  }
}
