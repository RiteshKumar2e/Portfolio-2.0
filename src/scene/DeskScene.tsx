import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useGLTF, useProgress } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { bookCovers, profile, screenCode } from "../data";
import { resumeFileFor } from "../derived";
import { resumes, type ResumeKind } from "../data";
import { sig } from "../signature";
import { PlatformGame } from "./platformGame";

RectAreaLightUniformsLib.init();

const MODEL = "/models/night-desk.glb";

/* ---------- monitor: a code editor that types itself ---------- */
const CODE: { t: string; c: string }[][] = [
  [{ t: "const ", c: "#c792ea" }, { t: "engineer", c: "#82aaff" }, { t: " = {", c: "#cfd8e3" }],
  [{ t: "  name: ", c: "#cfd8e3" }, { t: `"${profile.name}"`, c: "#c3e88d" }, { t: ",", c: "#cfd8e3" }],
  [{ t: "  role: ", c: "#cfd8e3" }, { t: `"${profile.role}"`, c: "#c3e88d" }, { t: ",", c: "#cfd8e3" }],
  [{ t: "  stack: ", c: "#cfd8e3" }, { t: JSON.stringify(profile.stack.slice(0, 4)), c: "#c3e88d" }, { t: ",", c: "#cfd8e3" }],
  [{ t: "  shipped: {", c: "#cfd8e3" }],
  ...screenCode.shipped.map((s) => [{ t: `    ${s.key}: `, c: "#cfd8e3" }, { t: `"${s.value}"`, c: "#f2a65a" }, { t: ",", c: "#cfd8e3" }]),
  [{ t: "  },", c: "#cfd8e3" }],
  [{ t: "  status: ", c: "#cfd8e3" }, { t: '"open to work"', c: "#7fe0c3" }, { t: ",", c: "#cfd8e3" }],
  [{ t: "};", c: "#cfd8e3" }],
  [],
  [{ t: "ship", c: "#82aaff" }, { t: "(engineer);", c: "#cfd8e3" }],
];
const TOTAL_CHARS = CODE.reduce((n, line) => n + line.reduce((m, s) => m + s.t.length, 0) + 1, 0);

const SCREEN_W = 2048;
const SCREEN_H = 1152;
const SCREEN_K = SCREEN_W / 1280;

/* ---------- the résumé, shown on the monitor as a PDF viewer ---------- */
const resumeImgs: Partial<Record<ResumeKind, HTMLImageElement>> =
  typeof Image !== "undefined"
    ? (Object.fromEntries(Object.entries(resumes).map(([k, r]) => [k, Object.assign(new Image(), { src: r.image })])) as Record<ResumeKind, HTMLImageElement>)
    : {};
let resumeKind: ResumeKind = "sde";
let resumeImg: HTMLImageElement | null = resumeImgs.sde ?? null;
/** Which résumé the monitor shows (SDE or ML). Call before opening it. */
export function setScreenResume(kind: ResumeKind) {
  resumeKind = kind;
  resumeImg = resumeImgs[kind] ?? null;
}
const PAGE_W = 1240;
const PAGE_TOP = 118;
function resumeMaxScroll() {
  if (!resumeImg?.naturalWidth) return 0;
  const ph = (PAGE_W * resumeImg.naturalHeight) / resumeImg.naturalWidth;
  return Math.max(0, PAGE_TOP + ph + 60 - SCREEN_H);
}
function drawResume(ctx: CanvasRenderingContext2D, scroll: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#3b404c";
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  const x = (SCREEN_W - PAGE_W) / 2;
  if (resumeImg?.complete && resumeImg.naturalWidth) {
    const ph = (PAGE_W * resumeImg.naturalHeight) / resumeImg.naturalWidth;
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(x + 10, PAGE_TOP - scroll + 12, PAGE_W, ph);
    ctx.drawImage(resumeImg, x, PAGE_TOP - scroll, PAGE_W, ph);
    // scrollbar
    const max = resumeMaxScroll();
    const trackH = SCREEN_H - 120;
    const thumbH = Math.max(80, (trackH * SCREEN_H) / (PAGE_TOP + ph + 60));
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(SCREEN_W - 28, 104, 10, trackH);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillRect(SCREEN_W - 28, 104 + (max ? (scroll / max) * (trackH - thumbH) : 0), 10, thumbH);
  } else {
    ctx.fillStyle = "#cfd8e3";
    ctx.font = "500 40px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText("Opening résumé…", SCREEN_W / 2, SCREEN_H / 2);
    ctx.textAlign = "left";
  }
  // toolbar, drawn last so the page scrolls underneath it
  ctx.fillStyle = "#1e222b";
  ctx.fillRect(0, 0, SCREEN_W, 92);
  ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(46 + i * 38, 46, 12, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = "#e9edf5";
  ctx.font = "600 34px 'Inter', sans-serif";
  ctx.fillText(resumeFileFor(resumeKind), 190, 58);
  ctx.fillStyle = "#8f9ab2";
  ctx.font = "500 28px 'JetBrains Mono', monospace";
  ctx.textAlign = "right";
  ctx.fillText("Page 1 / 1  ·  scroll to read", SCREEN_W - 50, 57);
  ctx.textAlign = "left";
}

function makeScreen() {
  const canvas = document.createElement("canvas");
  canvas.width = SCREEN_W;
  canvas.height = SCREEN_H;
  const ctx = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  function draw(typed: number, cursorOn: boolean) {
    ctx.setTransform(SCREEN_K, 0, 0, SCREEN_K, 0, 0);
    ctx.fillStyle = "#0b1020";
    ctx.fillRect(0, 0, 1280, 720);
    // title bar
    ctx.fillStyle = "#121a30";
    ctx.fillRect(0, 0, 1280, 56);
    ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(32 + i * 26, 28, 8, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = "#1a2442";
    ctx.fillRect(130, 10, 210, 46);
    ctx.font = "500 22px 'JetBrains Mono', monospace";
    ctx.fillStyle = "#cfd8e3";
    ctx.fillText("engineer.ts", 160, 41);
    // gutter
    ctx.fillStyle = "#0e1428";
    ctx.fillRect(0, 56, 70, 664);
    ctx.font = "500 27px 'JetBrains Mono', monospace";
    let left = typed;
    let cx = 90,
      cy = 108;
    CODE.forEach((line, li) => {
      const y = 108 + li * 44;
      ctx.fillStyle = "#3a4668";
      ctx.fillText(String(li + 1).padStart(2, " "), 18, y);
      let x = 90;
      for (const seg of line) {
        if (left <= 0) break;
        const part = seg.t.slice(0, left);
        ctx.fillStyle = seg.c;
        ctx.fillText(part, x, y);
        x += ctx.measureText(part).width;
        left -= part.length;
        cx = x;
        cy = y;
      }
      if (left > 0) {
        left -= 1;
        if (left > 0) {
          cx = 90;
          cy = y + 44;
        }
      }
    });
    if (cursorOn) {
      ctx.fillStyle = "#f2a65a";
      ctx.fillRect(cx + 2, cy - 24, 13, 30);
    }
    // status bar
    ctx.fillStyle = "#1d6fd8";
    ctx.fillRect(0, 690, 1280, 30);
    ctx.font = "500 18px 'JetBrains Mono', monospace";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("main  ·  TypeScript  ·  Ln " + CODE.length + "  ·  " + profile.location, 18, 712);
    ctx.textAlign = "right";
    ctx.fillText("▶ click the screen to play Debug Run", 1262, 712);
    ctx.textAlign = "left";
    tex.needsUpdate = true;
  }
  return { tex, draw, ctx };
}

function makeSky() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 400;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 400);
  g.addColorStop(0, "#0d1a4a");
  g.addColorStop(1, "#3a4f9a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 400);
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 160; i++) {
    const r = rnd() * 1.4 + 0.3;
    ctx.fillStyle = `rgba(255,255,255,${0.4 + rnd() * 0.6})`;
    ctx.beginPath();
    ctx.arc(rnd() * 512, rnd() * 300, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // moon
  const mg = ctx.createRadialGradient(380, 110, 10, 380, 110, 90);
  mg.addColorStop(0, "rgba(255,248,225,0.9)");
  mg.addColorStop(0.35, "rgba(200,215,255,0.25)");
  mg.addColorStop(1, "rgba(120,140,255,0)");
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(380, 110, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff6dc";
  ctx.beginPath();
  ctx.arc(380, 110, 30, 0, Math.PI * 2);
  ctx.fill();
  // distant skyline
  ctx.fillStyle = "#070c1e";
  let x = 0;
  while (x < 512) {
    const w = 18 + rnd() * 40;
    const h = 30 + rnd() * 70;
    ctx.fillRect(x, 400 - h, w, h);
    ctx.fillStyle = "rgba(255,200,120,0.55)";
    for (let k = 0; k < 4; k++) if (rnd() > 0.55) ctx.fillRect(x + 4 + rnd() * (w - 8), 400 - h + 6 + rnd() * (h - 12), 3, 4);
    ctx.fillStyle = "#070c1e";
    x += w + 2;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------- book covers and spines, drawn to match the reader's covers ---------- */
const sigImg = typeof Image !== "undefined" ? Object.assign(new Image(), { src: sig.gold }) : null;
const GOLD = "#e9d6aa";

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function coverTexture(style: { title: string; sub: string; color: string }, w: number, h: number, spine = false) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const draw = () => {
    const g = ctx.createRadialGradient(w * 0.3, h * 0.15, 0, w * 0.3, h * 0.15, Math.max(w, h) * 1.1);
    g.addColorStop(0, shade(style.color, 0.18));
    g.addColorStop(1, shade(style.color, -0.45));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(233,214,170,0.55)";
    ctx.textAlign = "center";
    if (spine && w > h) {
      // spine of a book lying flat: title runs left to right
      ctx.lineWidth = Math.max(2, h * 0.06);
      [0.05, 0.08, 0.92, 0.95].forEach((x) => {
        ctx.beginPath();
        ctx.moveTo(w * x, 0);
        ctx.lineTo(w * x, h);
        ctx.stroke();
      });
      ctx.fillStyle = GOLD;
      ctx.font = `700 ${Math.round(h * 0.5)}px 'Bricolage Grotesque', 'Inter', sans-serif`;
      ctx.textBaseline = "middle";
      ctx.fillText(style.title.toUpperCase(), w / 2, h / 2 + 1);
      ctx.textBaseline = "alphabetic";
    } else if (spine) {
      ctx.lineWidth = Math.max(2, w * 0.06);
      [0.07, 0.1, 0.9, 0.93].forEach((y) => {
        ctx.beginPath();
        ctx.moveTo(0, h * y);
        ctx.lineTo(w, h * y);
        ctx.stroke();
      });
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = GOLD;
      ctx.font = `700 ${Math.round(w * 0.42)}px 'Bricolage Grotesque', 'Inter', sans-serif`;
      ctx.textBaseline = "middle";
      ctx.fillText(style.title.toUpperCase(), 0, 0);
      ctx.restore();
    } else {
      const s = Math.min(w, h);
      ctx.lineWidth = Math.max(2, s * 0.008);
      ctx.strokeRect(s * 0.06, s * 0.06, w - s * 0.12, h - s * 0.12);
      ctx.fillStyle = "rgba(233,214,170,0.8)";
      ctx.font = `500 ${Math.round(s * 0.04)}px 'JetBrains Mono', monospace`;
      ctx.fillText("C H A P T E R", w / 2, h * 0.24);
      if (sigImg?.complete && sigImg.naturalWidth) {
        const sw = w * 0.62;
        const sh = (sw * sigImg.naturalHeight) / sigImg.naturalWidth;
        ctx.drawImage(sigImg, (w - sw) / 2, h * 0.3, sw, sh);
      }
      ctx.fillStyle = "#f3e6c6";
      ctx.font = `700 ${Math.round(s * 0.12)}px 'Bricolage Grotesque', 'Inter', sans-serif`;
      ctx.fillText(style.title, w / 2, h * 0.64);
      ctx.fillStyle = GOLD;
      ctx.font = `italic 400 ${Math.round(s * 0.065)}px 'Instrument Serif', Georgia, serif`;
      ctx.fillText(style.sub, w / 2, h * 0.76);
    }
    tex.needsUpdate = true;
  };
  draw();
  // redraw once the signature image and web fonts have loaded
  sigImg?.addEventListener("load", draw, { once: true });
  document.fonts?.ready.then(draw);
  return tex;
}

/** Glue a cover (and a spine for shelf books) onto a book mesh. */
function dressBook(book: THREE.Mesh, section: string, face: "flat" | "shelf") {
  const style = bookCovers[section];
  book.geometry.computeBoundingBox();
  const size = new THREE.Vector3();
  book.geometry.boundingBox!.getSize(size);
  const mats: THREE.MeshLambertMaterial[] = [];
  const decal = (w: number, h: number, tex: THREE.Texture, place: (m: THREE.Mesh) => void) => {
    // fully matte like a printed cloth cover, so the lamp doesn't glare off it
    const mat = new THREE.MeshLambertMaterial({ map: tex, emissive: new THREE.Color("#ffffff"), emissiveMap: tex, emissiveIntensity: 0 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.raycast = () => {}; // clicks go through to the book itself
    m.castShadow = false;
    place(m);
    book.add(m);
    mats.push(mat);
  };
  const px = 360;
  if (face === "flat") {
    // lying flat: the cover is the top face; text reads from the front of the desk
    const w = size.x * 0.94;
    const h = size.z * 0.92;
    decal(w, h, coverTexture(style, px, Math.round((px * h) / w)), (m) => {
      m.rotation.x = -Math.PI / 2;
      m.position.y = size.y / 2 + 0.0008;
    });
    // spine faces the front of the desk, so the stack reads like real stacked books
    const sw = size.x * 0.96;
    const sh = size.y * 0.8;
    decal(sw, sh, coverTexture(style, 480, Math.round((480 * sh) / sw), true), (m) => {
      m.position.z = size.z / 2 + 0.0008;
    });
    // the lamp sits right above the stack: keep the covers from blowing out
    mats.forEach((mm) => mm.color.setScalar(0.6));
  } else {
    // standing on the shelf: the spine faces the room, the cover faces sideways
    const cw = size.z * 0.94;
    const ch = size.y * 0.94;
    decal(cw, ch, coverTexture(style, Math.round(px * (cw / ch)), px), (m) => {
      m.rotation.y = Math.PI / 2;
      m.position.x = size.x / 2 + 0.0008;
    });
    const sw = size.x * 0.86;
    const sh = size.y * 0.94;
    decal(sw, sh, coverTexture(style, 64, Math.round((64 * sh) / sw), true), (m) => {
      m.position.z = size.z / 2 + 0.0008;
    });
  }
  // the book's own colour matches its cover
  const bm = book.material as THREE.MeshStandardMaterial;
  bm.color.set(shade(style.color, -0.2));
  book.userData.decals = mats;
}

/* lamp brightness 0..1, eased toward on/off */
function useLampLevel(on: boolean) {
  const level = useRef(on ? 1 : 0);
  useFrame((_, dt) => {
    const target = on ? 1 : 0;
    level.current += (target - level.current) * (1 - Math.pow(0.002, dt));
  });
  return level;
}

/* books you can pull out and read, and objects you can slide around the desk */
export const BOOKS: Record<string, { section: string; label: string; face: "flat" | "shelf" }> = {
  ShelfBook1: { section: "about", label: "About me", face: "shelf" },
  ShelfBook2: { section: "work", label: "Selected work", face: "shelf" },
  ShelfBook3: { section: "projects", label: "Projects", face: "shelf" },
  BookA: { section: "journey", label: "My journey", face: "flat" },
  BookB: { section: "skills", label: "Skills", face: "flat" },
  BookC: { section: "contact", label: "Contact", face: "flat" },
};
const GROUPS: Record<string, string[]> = {
  mug: ["Mug", "MugHandle", "Coffee"],
  plant: ["PlantPot", "PlantSoil", "PlantLeaves"],
  mouse: ["Mouse"],
  notebook: ["Notebook"],
  books: ["BookA", "BookB", "BookC"],
  keyboard: ["KeyboardBase", "Keycaps"],
};
const GROUP_OF: Record<string, string> = Object.fromEntries(Object.entries(GROUPS).flatMap(([g, names]) => names.map((n) => [n, g])));
const FACE_Q = {
  flat: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
  shelf: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)),
};
const DESK_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.75);

type DeskProps = {
  lowPower: boolean;
  lampOn: boolean;
  onLampClick: () => void;
  onPowerOn: () => void;
  pulledSection: string | null;
  pulledHidden: boolean;
  onBookClick: (section: string) => void;
  gameActive: boolean;
  onGameChange: (on: boolean) => void;
  resumeActive: boolean;
  onResumeClose: () => void;
  onHover: (label: string | null) => void;
  dragging: React.MutableRefObject<boolean>;
};

/* ---------- the desk model ---------- */
function Desk({ lowPower, lampOn, onLampClick, onPowerOn, pulledSection, pulledHidden, onBookClick, gameActive, onGameChange, resumeActive, onResumeClose, onHover, dragging }: DeskProps) {
  const { scene } = useGLTF(MODEL);
  const { camera, gl, raycaster } = useThree();
  const screen = useMemo(() => makeScreen(), []);
  const sky = useMemo(() => makeSky(), []);
  const game = useMemo(() => new PlatformGame(), []);
  const start = useRef(performance.now());
  const lastDraw = useRef(0);
  const bulb = useRef<THREE.MeshStandardMaterial | null>(null);
  const level = useLampLevel(lampOn);
  const objects = useRef<Record<string, THREE.Object3D>>({});
  const rest = useRef<Record<string, { p: THREE.Vector3; q: THREE.Quaternion }>>({});
  const drag = useRef<{ names: string[]; hit: THREE.Vector3; from: Record<string, THREE.Vector3>; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  const pull = useRef<{ name: string; t0: number } | null>(null);
  const smooth = (x: number) => x * x * (3 - 2 * x);

  // index the meshes we interact with and remember where they rest
  useEffect(() => {
    scene.traverse((o) => {
      // nudge the desk stack out of the lamp's hottest spot so its covers stay readable
      if (BOOKS[o.name]?.face === "flat" && !o.userData.nudged) {
        o.position.x += 0.13;
        o.position.z += 0.05;
        o.userData.nudged = true;
      }
      if (BOOKS[o.name] || GROUP_OF[o.name]) {
        objects.current[o.name] = o;
        rest.current[o.name] = { p: o.position.clone(), q: o.quaternion.clone() };
      }
      if (BOOKS[o.name]) {
        // each book gets its own material so it can glow on its own when pulled out
        const m = o as THREE.Mesh;
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.roughness = 0.95;
        m.material = mat;
        if (!m.userData.decals) dressBook(m, BOOKS[o.name].section, BOOKS[o.name].face);
        mat.emissive = mat.color.clone();
        mat.emissiveIntensity = 0;
      }
    });
  }, [scene]);

  // remember which book is being pulled and when it started
  useEffect(() => {
    if (!pulledSection) {
      pull.current = null;
      return;
    }
    const name = Object.keys(BOOKS).find((n) => BOOKS[n].section === pulledSection);
    if (name) pull.current = { name, t0: performance.now() };
  }, [pulledSection]);

  // résumé on the monitor: wheel, keys and drag scroll the page
  const resumeScroll = useRef({ y: 0, target: 0 });
  useEffect(() => {
    if (!resumeActive) return;
    resumeScroll.current = { y: 0, target: 0 };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      resumeScroll.current.target += e.deltaY * 1.4;
    };
    const key = (e: KeyboardEvent) => {
      const r = resumeScroll.current;
      if (e.key === "Escape") return onResumeClose();
      if (e.key === "ArrowDown") r.target += 120;
      else if (e.key === "ArrowUp") r.target -= 120;
      else if (e.key === "PageDown" || e.key === " ") r.target += 600;
      else if (e.key === "PageUp") r.target -= 600;
      else if (e.key === "Home") r.target = 0;
      else if (e.key === "End") r.target = 1e6;
      else return;
      e.preventDefault();
    };
    let lastY: number | null = null;
    const down = (e: PointerEvent) => (lastY = e.clientY);
    const move = (e: PointerEvent) => {
      if (lastY === null) return;
      resumeScroll.current.target -= (e.clientY - lastY) * 2.2;
      lastY = e.clientY;
    };
    const up = () => (lastY = null);
    const el = gl.domElement;
    window.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [resumeActive, gl, onResumeClose]);

  // keyboard for the game
  useEffect(() => {
    if (!gameActive) return;
    game.state = "title";
    const GAME_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "Space", "KeyA", "KeyD", "KeyW"];
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onGameChange(false);
      if (e.key === "Enter") {
        e.preventDefault();
        return game.press();
      }
      if (GAME_KEYS.includes(e.code)) {
        e.preventDefault();
        if (!e.repeat) game.setKey(e.code, true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (GAME_KEYS.includes(e.code)) game.setKey(e.code, false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      game.keys = { left: false, right: false, jump: false };
    };
  }, [gameActive, game, onGameChange]);

  // drag objects across the desk top
  useEffect(() => {
    const el = gl.domElement;
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(DESK_PLANE, hit)) return;
      const dx = hit.x - d.hit.x;
      const dz = hit.z - d.hit.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.006) d.moved = true;
      const anchor = d.from[d.names[0]];
      const cx = THREE.MathUtils.clamp(anchor.x + dx, -0.72, 0.72) - anchor.x;
      const cz = THREE.MathUtils.clamp(anchor.z + dz, -0.3, 0.3) - anchor.z;
      d.names.forEach((n) => {
        const o = objects.current[n];
        const f = d.from[n];
        o.position.set(f.x + cx, f.y, f.z + cz);
        rest.current[n].p.copy(o.position);
      });
    };
    const up = () => {
      if (!drag.current) return;
      justDragged.current = drag.current.moved;
      drag.current = null;
      dragging.current = false;
      document.body.style.cursor = "";
      setTimeout(() => (justDragged.current = false), 60);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [gl, camera, raycaster, dragging]);

  useEffect(() => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = !lowPower;
      m.receiveShadow = !lowPower;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (m.name === "Screen") {
        m.material = new THREE.MeshBasicMaterial({ map: screen.tex, toneMapped: false });
        m.castShadow = false;
      } else if (m.name === "WindowSky") {
        m.material = new THREE.MeshBasicMaterial({ map: sky, toneMapped: false });
      } else if (mat && mat.name === "LampBulb") {
        mat.emissiveIntensity = 6;
        mat.toneMapped = false;
        bulb.current = mat;
      }
    });
  }, [scene, screen, sky, lowPower]);

  const tmpP = useMemo(() => new THREE.Vector3(), []);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const fwd = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, dt) => {
    const lvl = level.current;
    if (bulb.current) {
      bulb.current.emissiveIntensity = 0.05 + lvl * 6;
      bulb.current.color.setRGB(0.25 + lvl * 0.75, 0.22 + lvl * 0.63, 0.2 + lvl * 0.4);
    }

    // a book slides out of the shelf (or lifts off the stack), then floats up to the camera, glowing;
    // when the reader closes it, it drifts back to where it rests
    const back = 1 - Math.pow(0.004, dt);
    const nowS = performance.now();
    for (const [name, cfg] of Object.entries(BOOKS)) {
      const o = objects.current[name];
      const r = rest.current[name];
      if (!o || !r) continue;
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      const isPulled = pulledSection === cfg.section && pull.current?.name === name;
      if (isPulled) {
        const e = Math.min(1, (nowS - pull.current!.t0) / 1000);
        const out = Math.min(1, e / 0.32);
        const fly = smooth(Math.min(1, Math.max(0, (e - 0.26) / 0.74)));
        // step 1: out of the shelf / off the stack
        tmpP.copy(r.p);
        if (cfg.face === "shelf") tmpP.z += 0.16 * smooth(out);
        else tmpP.y += 0.12 * smooth(out);
        // step 2: arc up toward the camera
        camera.getWorldDirection(fwd);
        const target = new THREE.Vector3().copy(camera.position).addScaledVector(fwd, cfg.face === "shelf" ? 0.52 : 0.58);
        target.y -= 0.02;
        tmpP.lerp(target, fly);
        tmpP.y += Math.sin(fly * Math.PI) * 0.08; // a little lift along the way
        tmpQ.copy(r.q).slerp(new THREE.Quaternion().copy(camera.quaternion).multiply(FACE_Q[cfg.face]), fly);
        o.position.copy(tmpP);
        o.quaternion.copy(tmpQ);
        o.visible = !pulledHidden;
        if (mat) mat.emissiveIntensity = 0.45 * fly;
        (o.userData.decals as THREE.MeshLambertMaterial[] | undefined)?.forEach((d) => (d.emissiveIntensity = 0.55 * fly));
      } else {
        o.visible = true;
        o.position.lerp(r.p, back);
        o.quaternion.slerp(r.q, back);
        if (mat) mat.emissiveIntensity += (0 - mat.emissiveIntensity) * back;
        (o.userData.decals as THREE.MeshLambertMaterial[] | undefined)?.forEach((d) => (d.emissiveIntensity += (0 - d.emissiveIntensity) * back));
      }
    }

    // monitor: code, game, and power state
    const now = performance.now();
    if (now - lastDraw.current < (gameActive || resumeActive ? 16 : 40)) return;
    const step = Math.min(0.05, (now - lastDraw.current) / 1000);
    lastDraw.current = now;
    const ctx = screen.ctx;
    if (resumeActive && lvl > 0.5) {
      const max = resumeMaxScroll();
      resumeScroll.current.target = Math.max(0, Math.min(max, resumeScroll.current.target));
      resumeScroll.current.y += (resumeScroll.current.target - resumeScroll.current.y) * Math.min(1, step * 12);
      drawResume(ctx, resumeScroll.current.y);
    } else if (gameActive && lvl > 0.5) {
      ctx.setTransform(SCREEN_K, 0, 0, SCREEN_K, 0, 0);
      game.update(step);
      game.draw(ctx);
    } else {
      const t = (now - start.current) / 1000;
      const cycle = TOTAL_CHARS / 22 + 5; // type at ~22 chars/s, hold 5s
      const typed = Math.min(TOTAL_CHARS, Math.floor((t % cycle) * 22));
      screen.draw(typed, Math.floor(t * 2) % 2 === 0);
    }
    ctx.setTransform(SCREEN_K, 0, 0, SCREEN_K, 0, 0);
    if (lvl < 0.995) {
      // CRT-style power down: picture fades into a collapsing line of light
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, (1 - lvl) * 1.15)})`;
      ctx.fillRect(0, 0, 1280, 720);
      if (lvl > 0.03 && lvl < 0.9) {
        const h = Math.max(3, 720 * lvl * lvl * 0.6);
        ctx.fillStyle = `rgba(200,225,255,${0.55 * (1 - lvl)})`;
        ctx.fillRect(1280 * (0.5 - lvl * 0.5), 360 - h / 2, 1280 * lvl, h);
      }
      if (lvl <= 0.03) {
        ctx.fillStyle = "rgba(140,160,200,0.22)";
        ctx.font = "500 24px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillText("● standby · click to power on", 640, 372);
        ctx.textAlign = "left";
      }
    }
    screen.tex.needsUpdate = true;
  });

  const labelFor = (o: THREE.Object3D): string | null => {
    if (/^Lamp/.test(o.name)) return lampOn ? "Switch everything off" : "Switch the lamp on";
    if (o.name === "Screen") return !lampOn ? "Power on the computer" : resumeActive ? "Scroll to read" : gameActive ? "Click to start / jump" : "Play “Debug Run”";
    if (BOOKS[o.name]) return `📖 ${BOOKS[o.name].label} · click to read`;
    if (GROUP_OF[o.name] && !lowPower) return "Drag to move";
    return null;
  };

  return (
    <primitive
      object={scene}
      onPointerDown={(e: { object: THREE.Object3D; point: THREE.Vector3; stopPropagation: () => void }) => {
        const g = GROUP_OF[e.object.name];
        if (!g || lowPower) return;
        e.stopPropagation();
        const names = GROUPS[g];
        const hit = new THREE.Vector3();
        raycaster.ray.intersectPlane(DESK_PLANE, hit);
        drag.current = { names, hit, from: Object.fromEntries(names.map((n) => [n, objects.current[n].position.clone()])), moved: false };
        dragging.current = true;
        document.body.style.cursor = "grabbing";
      }}
      onClick={(e: { object: THREE.Object3D; stopPropagation: () => void }) => {
        if (justDragged.current) return;
        const n = e.object.name;
        if (/^Lamp/.test(n)) {
          e.stopPropagation();
          onLampClick();
        } else if (n === "Screen") {
          e.stopPropagation();
          if (!lampOn) onPowerOn();
          else if (resumeActive) return;
          else if (!gameActive) onGameChange(true);
          else game.press();
        } else if (BOOKS[n]) {
          e.stopPropagation();
          onBookClick(BOOKS[n].section);
        }
      }}
      onPointerOver={(e: { object: THREE.Object3D; stopPropagation: () => void }) => {
        e.stopPropagation();
        const label = labelFor(e.object);
        onHover(label);
        if (!drag.current) document.body.style.cursor = label ? (GROUP_OF[e.object.name] && !BOOKS[e.object.name] ? "grab" : "pointer") : "";
      }}
      onPointerOut={() => {
        onHover(null);
        if (!drag.current) document.body.style.cursor = "";
      }}
    />
  );
}

/* ---------- dust drifting through the lamp light ---------- */
function Dust({ count = 140, lampOn }: { count?: number; lampOn: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const matRef = useRef<THREE.PointsMaterial>(null);
  const level = useLampLevel(lampOn);
  const positions = useMemo(() => {
    const a = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      a[i * 3] = -0.75 + Math.random() * 0.8;
      a[i * 3 + 1] = 0.8 + Math.random() * 0.55;
      a[i * 3 + 2] = -0.25 + Math.random() * 0.55;
    }
    return a;
  }, [count]);
  useFrame((_, dt) => {
    const p = ref.current;
    if (!p) return;
    const arr = p.geometry.attributes.position.array as Float32Array;
    const t = performance.now() / 1000;
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 1] += Math.sin(t * 0.6 + i) * dt * 0.01 + dt * 0.006;
      arr[i * 3] += Math.cos(t * 0.4 + i * 1.7) * dt * 0.008;
      if (arr[i * 3 + 1] > 1.4) arr[i * 3 + 1] = 0.8;
    }
    p.geometry.attributes.position.needsUpdate = true;
    if (matRef.current) matRef.current.opacity = 0.7 * level.current;
  });
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial ref={matRef} size={0.005} color="#ffd9a8" transparent opacity={0.7} depthWrite={false} sizeAttenuation />
    </points>
  );
}

/* ---------- camera that follows scroll progress ---------- */
type Shot = { pos: THREE.Vector3; look: THREE.Vector3 };
function CameraRig({
  progress,
  compact,
  gameActive,
  resumeActive,
  dragging,
}: {
  progress: React.MutableRefObject<number>;
  compact: boolean;
  gameActive: boolean;
  resumeActive: boolean;
  dragging: React.MutableRefObject<boolean>;
}) {
  const { camera, pointer } = useThree();
  const par = useRef(new THREE.Vector2());
  const gameShot = useMemo(
    () => ({ pos: new THREE.Vector3(0, 1.115, compact ? 1.38 : 0.5), look: new THREE.Vector3(0, 1.11, -0.16) }),
    [compact]
  );
  const shots: Shot[] = useMemo(
    () =>
      compact
        ? [
            { pos: new THREE.Vector3(0.1, 1.7, 3.1), look: new THREE.Vector3(0, 0.68, -0.1) },
            { pos: new THREE.Vector3(-0.15, 1.5, 2.45), look: new THREE.Vector3(0, 0.84, -0.12) },
            { pos: new THREE.Vector3(0, 1.22, 1.9), look: new THREE.Vector3(0, 1.11, -0.16) },
            { pos: new THREE.Vector3(0, 1.11, 1.38), look: new THREE.Vector3(0, 1.11, -0.16) },
          ]
        : [
            { pos: new THREE.Vector3(-0.55, 1.42, 1.95), look: new THREE.Vector3(-0.42, 1.0, -0.05) },
            { pos: new THREE.Vector3(-0.32, 1.32, 1.4), look: new THREE.Vector3(-0.12, 1.02, -0.12) },
            { pos: new THREE.Vector3(0.04, 1.19, 0.78), look: new THREE.Vector3(0, 1.1, -0.16) },
            { pos: new THREE.Vector3(0, 1.11, 0.16), look: new THREE.Vector3(0, 1.11, -0.16) },
          ],
    [compact]
  );
  const cur = useRef({ pos: shots[0].pos.clone(), look: shots[0].look.clone() });
  const tmpP = new THREE.Vector3();
  const tmpL = new THREE.Vector3();
  const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

  useFrame((_, dt) => {
    // a slow, cinematic dolly: wide shot → over the desk → toward the monitor → into the screen
    const p = Math.min(1, Math.max(0, progress.current));
    const stops = [0, 0.3, 0.64, 1];
    let seg = 0;
    while (seg < stops.length - 2 && p > stops[seg + 1]) seg++;
    const local = ease((p - stops[seg]) / (stops[seg + 1] - stops[seg]));
    tmpP.lerpVectors(shots[seg].pos, shots[seg + 1].pos, local);
    tmpL.lerpVectors(shots[seg].look, shots[seg + 1].look, local);
    if (gameActive || resumeActive) {
      tmpP.copy(gameShot.pos);
      tmpL.copy(gameShot.look);
    }
    // gentle parallax, fading out near the screen; frozen while dragging or playing
    if (!dragging.current && !gameActive && !resumeActive) {
      const amt = (1 - p) * 0.08;
      par.current.set(pointer.x * amt, pointer.y * amt * 0.5);
    } else if (gameActive || resumeActive) par.current.set(0, 0);
    tmpP.x += par.current.x;
    tmpP.y += par.current.y;
    const k = 1 - Math.pow(gameActive || resumeActive ? 0.01 : 0.03, dt); // softer follow = smoother glide
    cur.current.pos.lerp(tmpP, k);
    cur.current.look.lerp(tmpL, k);
    camera.position.copy(cur.current.pos);
    camera.lookAt(cur.current.look);
  });
  return null;
}

function Lights({ lowPower, lampOn }: { lowPower: boolean; lampOn: boolean }) {
  const screenLight = useRef<THREE.RectAreaLight>(null);
  const lamp = useRef<THREE.PointLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const level = useLampLevel(lampOn);
  useEffect(() => {
    screenLight.current?.lookAt(0, 1.0, 1.5);
  }, []);
  useFrame(() => {
    const l = level.current;
    if (lamp.current) lamp.current.intensity = 2.6 * l;
    if (ambient.current) ambient.current.intensity = 0.12 + 0.06 * l;
    if (screenLight.current) screenLight.current.intensity = 4 * l; // the monitor powers down with the lamp
  });
  return (
    <>
      <ambientLight ref={ambient} intensity={0.18} color="#5a6fb0" />
      <pointLight
        ref={lamp}
        position={[-0.4, 0.95, 0.05]}
        intensity={2.6}
        distance={3}
        decay={2}
        color="#ffb26b"
        castShadow={!lowPower}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.002}
      />
      <rectAreaLight ref={screenLight} position={[0, 1.11, -0.12]} width={0.6} height={0.34} intensity={4} color="#7aa8ff" />
      <directionalLight position={[0.9, 1.7, -0.6]} intensity={0.45} color="#7f93ff" />
    </>
  );
}

export function LoadingVeil() {
  const { progress } = useProgress();
  const [timedOut, setTimedOut] = useState(false);
  const [signed, setSigned] = useState(false); // let the signature finish writing
  useEffect(() => {
    const id = setTimeout(() => setTimedOut(true), 9000);
    const s = setTimeout(() => setSigned(true), 2400);
    return () => {
      clearTimeout(id);
      clearTimeout(s);
    };
  }, []);
  const done = (progress >= 100 && signed) || timedOut;
  // tell the page the desk is visible, once (the hero copy waits for this)
  useEffect(() => {
    if (!done) return;
    const w = window as Window & { __veilDone?: boolean };
    if (w.__veilDone) return;
    w.__veilDone = true;
    window.dispatchEvent(new Event("veil:done"));
  }, [done]);
  return (
    <div className={`veil ${done ? "veil--done" : ""}`} aria-hidden={done}>
      <img src={sig.white} alt={profile.name} className="veil__sig sig-write sig-write--slow" />
      <div className="veil__bar">
        <span style={{ transform: `scaleX(${progress / 100})` }} />
      </div>
      <p>Setting up the desk… {Math.round(progress)}%</p>
    </div>
  );
}

export default function DeskScene({
  progress,
  running,
  compact,
  lampOn,
  onLampClick,
  onPowerOn,
  pulledSection,
  pulledHidden = false,
  onBookClick,
  gameActive,
  onGameChange,
  resumeActive = false,
  onResumeClose = () => {},
  onHover,
}: {
  pulledHidden?: boolean;
  progress: React.MutableRefObject<number>;
  running: boolean;
  compact: boolean;
  lampOn: boolean;
  onLampClick: () => void;
  onPowerOn: () => void;
  pulledSection: string | null;
  onBookClick: (section: string) => void;
  gameActive: boolean;
  onGameChange: (on: boolean) => void;
  resumeActive?: boolean;
  onResumeClose?: () => void;
  onHover: (label: string | null) => void;
}) {
  const lowPower = compact;
  const dragging = useRef(false);
  return (
    <Canvas
      className="desk-canvas"
      frameloop={running ? "always" : "never"}
      shadows={!lowPower}
      dpr={lowPower ? [1, 1.5] : [1, 2]}
      camera={{ fov: compact ? 52 : 38, near: 0.05, far: 30, position: [-0.55, 1.42, 1.95] }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl, scene }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        scene.background = new THREE.Color("#04060d");
        scene.fog = new THREE.Fog("#04060d", 3.5, 7);
      }}
    >
      <Suspense fallback={null}>
        <Desk
          lowPower={lowPower}
          lampOn={lampOn}
          onLampClick={onLampClick}
          onPowerOn={onPowerOn}
          pulledSection={pulledSection}
          pulledHidden={pulledHidden}
          onBookClick={onBookClick}
          gameActive={gameActive}
          onGameChange={onGameChange}
          resumeActive={resumeActive}
          onResumeClose={onResumeClose}
          onHover={onHover}
          dragging={dragging}
        />
        <Dust count={lowPower ? 60 : 140} lampOn={lampOn} />
      </Suspense>
      <Lights lowPower={lowPower} lampOn={lampOn} />
      <CameraRig progress={progress} compact={compact} gameActive={gameActive} resumeActive={resumeActive} dragging={dragging} />
      {!lowPower && (
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.85} luminanceSmoothing={0.2} />
          <Vignette offset={0.3} darkness={0.75} />
        </EffectComposer>
      )}
    </Canvas>
  );
}

useGLTF.preload(MODEL);
