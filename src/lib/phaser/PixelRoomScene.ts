import * as Phaser from "phaser";
import {
  AVATAR_OPTIONS,
  avatarColor,
  type AvatarId,
  type GuestIdentity,
} from "@/lib/guest/identity";
import { registerRoomTextures } from "./textures";

export const ROOM_WIDTH = 640;
export const ROOM_HEIGHT = 400;

export interface PixelRoomSceneData {
  identity: GuestIdentity;
  stubCount: number;
}

interface StubActor {
  sprite: Phaser.Physics.Arcade.Sprite;
  label: Phaser.GameObjects.Text;
  dir: 1 | -1;
  timer: number;
}

export class PixelRoomScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private playerLabel!: Phaser.GameObjects.Text;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private walls!: Phaser.Physics.Arcade.StaticGroup;
  private stubs: StubActor[] = [];
  private identity!: GuestIdentity;

  constructor() {
    super("PixelRoomScene");
  }

  init(data: PixelRoomSceneData) {
    this.identity = data?.identity;
    this.stubs = [];
    this.registry.set("stubCount", Math.max(0, data?.stubCount ?? 2));
  }

  create() {
    if (!this.identity?.avatarId) {
      console.error("PixelRoomScene missing identity payload", this.identity);
      return;
    }
    registerRoomTextures(this);
    this.cameras.main.setBackgroundColor("#b9ddd4");
    this.physics.world.setBounds(16, 56, ROOM_WIDTH - 32, ROOM_HEIGHT - 72);

    this.drawRoom();
    this.walls = this.physics.add.staticGroup();
    this.addFurnitureColliders();

    const spawnX = ROOM_WIDTH / 2;
    const spawnY = ROOM_HEIGHT / 2 + 40;
    this.player = this.physics.add.sprite(
      spawnX,
      spawnY,
      `avatar-${this.identity.avatarId}`,
    );
    this.player.setCollideWorldBounds(true);
    this.player.setDepth(10);
    this.player.setScale(2);
    const playerBody = this.player.body as Phaser.Physics.Arcade.Body;
    playerBody.setSize(10, 8).setOffset(3, 14);

    this.playerLabel = this.add
      .text(spawnX, spawnY - 28, this.identity.nickname, {
        fontFamily: "monospace",
        fontSize: "10px",
        color: "#102532",
        backgroundColor: "#f4fafccc",
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(11);

    this.physics.add.collider(this.player, this.walls);

    const stubCount = Number(this.registry.get("stubCount") ?? 2);
    this.spawnStubs(stubCount);

    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
    }

    this.add
      .text(16, ROOM_HEIGHT - 18, "WASD / ←↑↓→ 이동", {
        fontFamily: "monospace",
        fontSize: "10px",
        color: "#3d5866",
      })
      .setDepth(20)
      .setAlpha(0.85);
  }

  update(_: number, delta: number) {
    if (!this.player?.body || !this.cursors || !this.wasd) return;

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
    this.playerLabel.setPosition(this.player.x, this.player.y - 28);

    this.stubs.forEach((stub) => {
      stub.timer -= delta;
      if (stub.timer <= 0) {
        stub.dir = stub.dir === 1 ? -1 : 1;
        stub.timer = 1800 + Math.random() * 2200;
      }
      stub.sprite.setVelocityX(stub.dir * 28);
      stub.sprite.setVelocityY(0);
      stub.label.setPosition(stub.sprite.x, stub.sprite.y - 26);
    });
  }

  private drawRoom() {
    for (let y = 56; y < ROOM_HEIGHT - 16; y += 32) {
      for (let x = 16; x < ROOM_WIDTH - 16; x += 32) {
        this.add.image(x + 16, y + 16, "floor").setDepth(0);
      }
    }

    for (let x = 16; x < ROOM_WIDTH - 16; x += 32) {
      this.add.image(x + 16, 40, "wall").setDepth(1);
    }

    this.add.image(ROOM_WIDTH / 2, 42, "window").setDepth(2).setScale(1.4);
    this.add.image(ROOM_WIDTH / 2, 230, "rug").setDepth(1).setScale(1.6);

    // WAVE deco line on back wall
    const wave = this.add.graphics().setDepth(2);
    wave.lineStyle(3, 0x1494c2, 0.55);
    wave.beginPath();
    for (let x = 40; x <= ROOM_WIDTH - 40; x += 8) {
      const y = 70 + Math.sin(x / 18) * 5;
      if (x === 40) wave.moveTo(x, y);
      else wave.lineTo(x, y);
    }
    wave.strokePath();

    this.add
      .text(ROOM_WIDTH / 2, 88, "IEUM PIXEL ROOM", {
        fontFamily: "monospace",
        fontSize: "11px",
        color: "#0b6f96",
      })
      .setOrigin(0.5)
      .setDepth(3);
  }

  private addFurnitureColliders() {
    const sofa = this.walls
      .create(120, 150, "sofa")
      .setScale(1.2)
      .refreshBody() as Phaser.Physics.Arcade.Sprite;
    (sofa.body as Phaser.Physics.Arcade.StaticBody)
      .setSize(sofa.displayWidth * 0.9, sofa.displayHeight * 0.45)
      .setOffset(4, 18);

    const table = this.walls
      .create(ROOM_WIDTH - 130, 200, "table")
      .setScale(1.3)
      .refreshBody() as Phaser.Physics.Arcade.Sprite;
    (table.body as Phaser.Physics.Arcade.StaticBody)
      .setSize(table.displayWidth * 0.9, table.displayHeight * 0.4)
      .setOffset(2, 16);

    this.walls.create(70, 210, "plant").setScale(1.4).refreshBody();
    this.walls
      .create(ROOM_WIDTH - 70, 140, "plant")
      .setScale(1.4)
      .refreshBody();
  }

  private spawnStubs(count: number) {
    const pool = AVATAR_OPTIONS.filter(
      (option) => option.id !== this.identity.avatarId,
    );
    const names = ["mina", "jun", "aria", "leo", "yoon", "sue"];
    const spots = [
      { x: 220, y: 260 },
      { x: 400, y: 180 },
      { x: 480, y: 280 },
      { x: 180, y: 190 },
    ];

    for (let i = 0; i < Math.min(count, spots.length); i += 1) {
      const avatar = pool[i % pool.length] as { id: AvatarId };
      const spot = spots[i]!;
      const sprite = this.physics.add.sprite(
        spot.x,
        spot.y,
        `avatar-${avatar.id}`,
      );
      sprite.setScale(2);
      sprite.setDepth(8);
      sprite.setCollideWorldBounds(true);
      (sprite.body as Phaser.Physics.Arcade.Body).setSize(10, 8).setOffset(3, 14);
      this.physics.add.collider(sprite, this.walls);
      this.physics.add.collider(sprite, this.player);

      const label = this.add
        .text(spot.x, spot.y - 26, names[i % names.length]!, {
          fontFamily: "monospace",
          fontSize: "9px",
          color: "#3d5866",
          backgroundColor: "#ffffffaa",
          padding: { x: 3, y: 1 },
        })
        .setOrigin(0.5)
        .setDepth(9);

      // Tint hint so stubs feel distinct
      sprite.setTint(avatarColor(avatar.id));

      this.stubs.push({
        sprite,
        label,
        dir: i % 2 === 0 ? 1 : -1,
        timer: 1000 + i * 400,
      });
    }
  }
}
