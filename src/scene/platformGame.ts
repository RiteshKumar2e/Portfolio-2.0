/**
 * "Debug Run": an original side-scrolling platformer drawn on the monitor canvas.
 * Run and jump across code-block platforms, stomp the bugs, collect commit gems,
 * and reach the deploy rocket.
 */
const W = 1280;
const H = 720;
const T = 48; // tile size
const ROWS = 15;

type Bug = { x: number; y: number; vx: number; alive: boolean; squash: number };
type Gem = { x: number; y: number; got: boolean };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string };

/** Build the level as rows of characters. # ground, B brick, = thin platform, K checkpoint, F finish. */
function buildLevel(): string[] {
  const cols = 150;
  const g: string[][] = Array.from({ length: ROWS }, () => Array(cols).fill(" "));
  const set = (c: number, r: number, ch: string) => {
    if (c >= 0 && c < cols && r >= 0 && r < ROWS) g[r][c] = ch;
  };
  // ground (two rows) with a few pits
  const pits = [[22, 24], [41, 44], [63, 65], [88, 91], [112, 114]];
  for (let c = 0; c < cols; c++) {
    if (pits.some(([a, b]) => c >= a && c <= b)) continue;
    set(c, 13, "#");
    set(c, 14, "#");
  }
  // brick runs and floating platforms
  const bricks: [number, number, number][] = [
    [10, 9, 4], [17, 6, 3], [27, 9, 5], [35, 7, 3], [46, 9, 4], [52, 6, 4], [58, 9, 3],
    [68, 8, 6], [76, 5, 3], [83, 9, 4], [94, 8, 4], [100, 5, 5], [107, 9, 3], [117, 8, 5], [125, 6, 4], [131, 9, 3],
  ];
  bricks.forEach(([c, r, len]) => {
    for (let i = 0; i < len; i++) set(c + i, r, "B");
  });
  const thin: [number, number, number][] = [[21, 10, 5], [40, 10, 6], [62, 10, 5], [87, 10, 6], [111, 10, 5]];
  thin.forEach(([c, r, len]) => {
    for (let i = 0; i < len; i++) set(c + i, r, "=");
  });
  // stairs up to the finish
  for (let s = 0; s < 5; s++) for (let r = 12 - s; r <= 12; r++) set(138 + s, r, "B");
  set(72, 12, "K"); // checkpoint
  set(146, 12, "F"); // deploy rocket
  return g.map((row) => row.join(""));
}

const LEVEL = buildLevel();
const COLS = LEVEL[0].length;
const solid = (c: number, r: number) => {
  if (c < 0 || c >= COLS) return true;
  if (r < 0) return false;
  if (r >= ROWS) return false;
  const ch = LEVEL[r][c];
  return ch === "#" || ch === "B" || ch === "=";
};

const GEM_SPOTS: [number, number][] = [
  [11, 8], [12, 8], [18, 5], [28, 8], [30, 8], [36, 6], [42, 9], [44, 9], [47, 8], [53, 5], [55, 5], [59, 8],
  [64, 9], [69, 7], [71, 7], [73, 7], [77, 4], [84, 8], [89, 9], [91, 9], [95, 7], [101, 4], [103, 4], [108, 8],
  [113, 9], [118, 7], [120, 7], [126, 5], [128, 5], [132, 8], [140, 7], [142, 6],
];
const BUG_SPOTS = [16, 30, 37, 50, 56, 70, 80, 97, 104, 120, 128, 134];

export class PlatformGame {
  state: "title" | "play" | "dead" | "over" | "win" = "title";
  keys = { left: false, right: false, jump: false };
  private jumpHeld = false;
  p = { x: 2 * T, y: 11 * T, vx: 0, vy: 0, w: 30, h: 44, onGround: false, face: 1, run: 0, coyote: 0, buffer: 0, hurt: 0 };
  bugs: Bug[] = [];
  gems: Gem[] = [];
  sparks: Spark[] = [];
  cam = 0;
  lives = 3;
  score = 0;
  time = 0;
  best = 0;
  checkpoint = 2 * T;
  deadTimer = 0;

  constructor() {
    try {
      this.best = Number(localStorage.getItem("debugrun-best") || 0);
    } catch {
      this.best = 0;
    }
    this.newGame();
    this.state = "title";
  }

  newGame() {
    this.lives = 3;
    this.score = 0;
    this.time = 0;
    this.checkpoint = 2 * T;
    this.gems = GEM_SPOTS.map(([c, r]) => ({ x: c * T + T / 2, y: r * T + T / 2, got: false }));
    this.respawn();
    this.state = "play";
  }

  private respawn() {
    Object.assign(this.p, { x: this.checkpoint, y: 11 * T, vx: 0, vy: 0, onGround: false, hurt: 1.2, coyote: 0, buffer: 0 });
    this.bugs = BUG_SPOTS.map((c, i) => ({ x: c * T, y: 12 * T + 18, vx: i % 2 ? 70 : -70, alive: true, squash: 0 }));
    this.cam = Math.max(0, this.p.x - W * 0.35);
  }

  /** Click / tap / Space: starts the game, restarts it, or jumps. */
  press() {
    if (this.state === "title" || this.state === "over" || this.state === "win") {
      this.newGame();
      return;
    }
    this.p.buffer = 0.15;
  }

  setKey(code: string, down: boolean) {
    if (code === "ArrowLeft" || code === "KeyA") this.keys.left = down;
    if (code === "ArrowRight" || code === "KeyD") this.keys.right = down;
    if (code === "Space" || code === "ArrowUp" || code === "KeyW") {
      if (down && !this.keys.jump) this.press();
      this.keys.jump = down;
    }
  }

  private burst(x: number, y: number, color: string, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 120 + Math.random() * 220;
      this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, life: 0.6, color });
    }
  }

  private loseLife() {
    if (this.state !== "play") return;
    this.lives -= 1;
    this.burst(this.p.x + this.p.w / 2, this.p.y + this.p.h / 2, "#ff7a6b", 18);
    this.state = "dead";
    this.deadTimer = 1.1;
  }

  update(dt: number) {
    dt = Math.min(dt, 1 / 30);
    this.sparks.forEach((s) => {
      s.vy += 900 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
    });
    this.sparks = this.sparks.filter((s) => s.life > 0);
    if (this.state === "dead") {
      this.deadTimer -= dt;
      if (this.deadTimer <= 0) {
        if (this.lives <= 0) this.state = "over";
        else {
          this.respawn();
          this.state = "play";
        }
      }
      return;
    }
    if (this.state !== "play") return;
    this.time += dt;
    const p = this.p;

    // horizontal movement with a little acceleration
    const want = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    const accel = p.onGround ? 2600 : 1700;
    if (want) {
      p.vx += want * accel * dt;
      p.face = want;
    } else {
      p.vx -= Math.sign(p.vx) * Math.min(Math.abs(p.vx), (p.onGround ? 2400 : 900) * dt);
    }
    p.vx = Math.max(-360, Math.min(360, p.vx));

    // jumping: coyote time + jump buffer, variable height
    p.coyote = p.onGround ? 0.1 : Math.max(0, p.coyote - dt);
    p.buffer = Math.max(0, p.buffer - dt);
    if (p.buffer > 0 && p.coyote > 0) {
      p.vy = -900;
      p.buffer = 0;
      p.coyote = 0;
      this.jumpHeld = true;
    }
    if (!this.keys.jump && p.vy < -300 && this.jumpHeld) {
      p.vy = -300;
      this.jumpHeld = false;
    }
    p.vy = Math.min(1100, p.vy + 2300 * dt);

    // move and collide, one axis at a time
    p.x += p.vx * dt;
    this.collide(true);
    p.y += p.vy * dt;
    p.onGround = false;
    this.collide(false);
    if (p.x < 0) p.x = 0;
    p.run += Math.abs(p.vx) * dt * 0.05;
    p.hurt = Math.max(0, p.hurt - dt);

    if (p.y > ROWS * T + 60) return this.loseLife();

    // checkpoint and finish
    const pc = Math.floor((p.x + p.w / 2) / T);
    if (pc >= 72 && this.checkpoint < 72 * T) {
      this.checkpoint = 72 * T;
      this.burst(72 * T + T / 2, 12 * T, "#7fe0c3", 14);
    }
    if (pc >= 146) {
      this.score += this.lives * 500 + Math.max(0, Math.round(300 - this.time) * 5);
      this.state = "win";
      if (this.score > this.best) {
        this.best = this.score;
        try {
          localStorage.setItem("debugrun-best", String(this.best));
        } catch {
          /* private mode */
        }
      }
      this.burst(146 * T + T / 2, 11 * T, "#f2a65a", 30);
      return;
    }

    // gems
    this.gems.forEach((g) => {
      if (!g.got && Math.abs(g.x - (p.x + p.w / 2)) < 30 && Math.abs(g.y - (p.y + p.h / 2)) < 36) {
        g.got = true;
        this.score += 100;
        this.burst(g.x, g.y, "#7fe0c3", 8);
      }
    });

    // bugs: patrol, turn at walls and ledges, get stomped
    this.bugs.forEach((b) => {
      if (!b.alive) {
        b.squash -= dt;
        return;
      }
      b.x += b.vx * dt;
      const ahead = Math.floor((b.vx > 0 ? b.x + 36 : b.x) / T);
      const row = Math.floor((b.y + 14) / T);
      if (solid(ahead, row) || !solid(ahead, row + 1)) b.vx *= -1;
      const overlap = p.x < b.x + 36 && p.x + p.w > b.x && p.y < b.y + 28 && p.y + p.h > b.y;
      if (overlap) {
        if (p.vy > 0 && p.y + p.h - b.y < 22) {
          b.alive = false;
          b.squash = 0.4;
          p.vy = -560;
          this.score += 200;
          this.burst(b.x + 18, b.y + 10, "#c792ea", 12);
        } else if (p.hurt <= 0) this.loseLife();
      }
    });

    // camera follows with a little look-ahead
    const target = Math.max(0, Math.min(COLS * T - W, p.x - W * 0.38 + p.face * 60));
    this.cam += (target - this.cam) * Math.min(1, dt * 5);
  }

  private collide(horizontal: boolean) {
    const p = this.p;
    const c0 = Math.floor(p.x / T);
    const c1 = Math.floor((p.x + p.w - 1) / T);
    const r0 = Math.floor(p.y / T);
    const r1 = Math.floor((p.y + p.h - 1) / T);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (!solid(c, r)) continue;
        const thin = r >= 0 && r < ROWS && LEVEL[r][c] === "=";
        if (horizontal) {
          if (thin) continue;
          if (p.vx > 0) p.x = c * T - p.w;
          else if (p.vx < 0) p.x = (c + 1) * T;
          p.vx = 0;
        } else {
          if (p.vy > 0) {
            if (thin && p.y + p.h - p.vy * (1 / 60) > r * T + 4) continue; // drop through thin platforms from below
            p.y = r * T - p.h;
            p.vy = 0;
            p.onGround = true;
          } else if (p.vy < 0 && !thin) {
            p.y = (r + 1) * T;
            p.vy = 0;
          }
        }
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    const t = performance.now() / 1000;
    // night sky with two layers of parallax skyline
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0b1230");
    g.addColorStop(1, "#24305e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 60; i++) {
      const x = ((i * 211 - this.cam * 0.05) % W + W) % W;
      ctx.fillStyle = `rgba(255,255,255,${0.3 + ((i * 37) % 10) / 20})`;
      ctx.fillRect(x, (i * 97) % 300, 2, 2);
    }
    [[0.2, "#151c40", 220], [0.45, "#1b2452", 150]].forEach(([speed, color, base]) => {
      ctx.fillStyle = color as string;
      for (let i = -1; i < 14; i++) {
        const bw = 120;
        const x = i * bw - ((this.cam * (speed as number)) % bw);
        const hgt = (base as number) + ((i * 53 + Math.floor((this.cam * (speed as number)) / bw) * 31) % 140);
        ctx.fillRect(x, H - hgt - 96, bw - 10, hgt);
      }
    });

    ctx.save();
    ctx.translate(-Math.round(this.cam), 0);
    const cStart = Math.max(0, Math.floor(this.cam / T) - 1);
    const cEnd = Math.min(COLS, cStart + Math.ceil(W / T) + 3);
    for (let r = 0; r < ROWS; r++) {
      for (let c = cStart; c < cEnd; c++) {
        const ch = LEVEL[r][c];
        const x = c * T;
        const y = r * T;
        if (ch === "#") {
          ctx.fillStyle = "#2a2f4a";
          ctx.fillRect(x, y, T, T);
          if (!solid(c, r - 1)) {
            ctx.fillStyle = "#7fe0c3";
            ctx.fillRect(x, y, T, 6);
            ctx.fillStyle = "#3a4466";
            ctx.fillRect(x, y + 6, T, 4);
          }
          ctx.fillStyle = "rgba(255,255,255,0.04)";
          ctx.fillRect(x + 6, y + 18, 14, 4);
          ctx.fillRect(x + 26, y + 32, 14, 4);
        } else if (ch === "B") {
          ctx.fillStyle = "#c46a2b";
          ctx.fillRect(x + 1, y + 1, T - 2, T - 2);
          ctx.fillStyle = "#e48a45";
          ctx.fillRect(x + 1, y + 1, T - 2, 6);
          ctx.fillStyle = "rgba(20,10,0,0.45)";
          ctx.font = "700 20px 'JetBrains Mono', monospace";
          ctx.textAlign = "center";
          ctx.fillText((c + r) % 2 ? "{}" : "</>", x + T / 2, y + 32);
          ctx.textAlign = "left";
        } else if (ch === "=") {
          ctx.fillStyle = "#5b7bd6";
          ctx.fillRect(x, y, T, 12);
          ctx.fillStyle = "#8fb0ff";
          ctx.fillRect(x, y, T, 3);
        } else if (ch === "K") {
          const on = this.checkpoint >= 72 * T;
          ctx.fillStyle = "#9aa5bb";
          ctx.fillRect(x + 20, y - 40, 5, 88);
          ctx.fillStyle = on ? "#7fe0c3" : "#59647e";
          ctx.beginPath();
          ctx.moveTo(x + 25, y - 40);
          ctx.lineTo(x + 58, y - 28);
          ctx.lineTo(x + 25, y - 16);
          ctx.fill();
        } else if (ch === "F") {
          // deploy rocket on its pad
          ctx.fillStyle = "#3a4466";
          ctx.fillRect(x - 20, y + 36, 90, 12);
          const bob = Math.sin(t * 3) * 3;
          ctx.fillStyle = "#e9edf5";
          ctx.beginPath();
          ctx.moveTo(x + 24, y - 70 + bob);
          ctx.quadraticCurveTo(x + 48, y - 40 + bob, x + 42, y + 30 + bob);
          ctx.lineTo(x + 6, y + 30 + bob);
          ctx.quadraticCurveTo(x, y - 40 + bob, x + 24, y - 70 + bob);
          ctx.fill();
          ctx.fillStyle = "#7aa8ff";
          ctx.beginPath();
          ctx.arc(x + 24, y - 20 + bob, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#f2a65a";
          ctx.fillRect(x + 12, y + 30 + bob, 24, 8 + Math.random() * 8);
          ctx.fillStyle = "#ffffff";
          ctx.font = "700 14px 'JetBrains Mono', monospace";
          ctx.fillText("DEPLOY", x - 4, y + 66);
        }
      }
    }

    // gems
    this.gems.forEach((gm) => {
      if (gm.got || gm.x < this.cam - T || gm.x > this.cam + W + T) return;
      const s = 10 * Math.abs(Math.cos(t * 3 + gm.x));
      const y = gm.y + Math.sin(t * 4 + gm.x) * 4;
      ctx.fillStyle = "#7fe0c3";
      ctx.beginPath();
      ctx.moveTo(gm.x, y - 13);
      ctx.lineTo(gm.x + s + 2, y);
      ctx.lineTo(gm.x, y + 13);
      ctx.lineTo(gm.x - s - 2, y);
      ctx.fill();
    });

    // bugs
    this.bugs.forEach((b) => {
      if (!b.alive && b.squash <= 0) return;
      ctx.save();
      ctx.translate(b.x + 18, b.y + 28);
      if (!b.alive) ctx.scale(1.3, 0.3);
      ctx.fillStyle = "#8a3ffc";
      ctx.beginPath();
      ctx.ellipse(0, -14, 18, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c792ea";
      ctx.fillRect(-1, -27, 2, 26);
      ctx.strokeStyle = "#2a1450";
      ctx.lineWidth = 3;
      const leg = Math.sin(t * 14 + b.x) * 4;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 9, -4);
        ctx.lineTo(i * 12 + leg, 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#ffffff";
      const ex = b.vx > 0 ? 8 : -8;
      ctx.fillRect(ex - 4, -20, 5, 5);
      ctx.fillRect(ex + 2, -20, 5, 5);
      ctx.restore();
    });

    // player: a little developer in an orange hoodie with headphones
    const p = this.p;
    if (this.state !== "dead" && !(p.hurt > 0 && Math.floor(t * 12) % 2)) {
      ctx.save();
      ctx.translate(p.x + p.w / 2, p.y);
      ctx.scale(p.face, 1);
      const stride = p.onGround && Math.abs(p.vx) > 20 ? Math.sin(p.run) * 7 : 0;
      ctx.fillStyle = "#1c2440"; // legs
      ctx.fillRect(-11, 32, 9, 12 + stride * 0.4);
      ctx.fillRect(2, 32, 9, 12 - stride * 0.4);
      ctx.fillStyle = "#f2a65a"; // hoodie
      ctx.fillRect(-14, 16, 28, 20);
      ctx.fillStyle = "#e48a45";
      ctx.fillRect(-14, 16, 28, 4);
      ctx.fillStyle = "#c98f6a"; // face
      ctx.fillRect(-10, 0, 20, 17);
      ctx.fillStyle = "#1a1410"; // hair
      ctx.fillRect(-11, -3, 22, 7);
      ctx.fillStyle = "#e9edf5"; // glasses
      ctx.fillRect(1, 6, 8, 4);
      ctx.fillStyle = "#2b3350"; // headphones
      ctx.fillRect(-13, 4, 5, 9);
      ctx.fillRect(-12, -5, 22, 3);
      ctx.restore();
    }
    this.sparks.forEach((s) => {
      ctx.globalAlpha = Math.max(0, s.life / 0.6);
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x, s.y, 5, 5);
    });
    ctx.globalAlpha = 1;
    ctx.restore();

    // HUD
    ctx.fillStyle = "rgba(4,6,13,0.55)";
    ctx.fillRect(24, 22, 380, 56);
    ctx.font = "700 26px 'JetBrains Mono', monospace";
    ctx.fillStyle = "#ff7a6b";
    ctx.fillText("♥".repeat(Math.max(0, this.lives)), 40, 60);
    ctx.fillStyle = "#7fe0c3";
    ctx.fillText(`◆ ${this.gems.filter((x) => x.got).length}/${this.gems.length}`, 140, 60);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(String(this.score).padStart(5, "0"), 290, 60);
    ctx.textAlign = "right";
    ctx.font = "500 18px 'JetBrains Mono', monospace";
    ctx.fillStyle = "#8f9ab2";
    ctx.fillText("Esc to exit", W - 36, 52);
    ctx.textAlign = "left";
    // progress bar to the deploy pad
    const prog = Math.min(1, p.x / (146 * T));
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(W / 2 - 160, 40, 320, 6);
    ctx.fillStyle = "#f2a65a";
    ctx.fillRect(W / 2 - 160, 40, 320 * prog, 6);

    const card = (title: string, sub: string, sub2?: string) => {
      ctx.fillStyle = "rgba(4,6,13,0.72)";
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 88px 'Bricolage Grotesque', 'Inter', sans-serif";
      ctx.fillText(title, W / 2, H / 2 - 40);
      ctx.font = "500 26px 'JetBrains Mono', monospace";
      ctx.fillStyle = "#f2a65a";
      ctx.fillText(sub, W / 2, H / 2 + 20);
      if (sub2) {
        ctx.fillStyle = "#8f9ab2";
        ctx.font = "500 20px 'JetBrains Mono', monospace";
        ctx.fillText(sub2, W / 2, H / 2 + 64);
      }
      ctx.textAlign = "left";
    };
    if (this.state === "title") card("DEBUG RUN", "← → to run · Space to jump · click to start", "Stomp the bugs, grab the commits, reach the deploy pad.");
    if (this.state === "over") card("Build failed", "Click or press Space to try again", `Score ${this.score} · best ${this.best}`);
    if (this.state === "win") card("Deployed! 🚀", `Score ${this.score}${this.score >= this.best ? " · new best" : ""}`, "Click or press Space to play again");
  }
}
