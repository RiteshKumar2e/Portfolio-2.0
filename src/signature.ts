/* Draws a handwritten signature from `signature.text` in three colours.
   Runs once before the app starts, so no signature image files are needed. */
import { signature } from "./data";

export const sig = { white: "", gold: "", ink: "" };

function draw(color: string) {
  const font = "700 220px 'Caveat', 'Segoe Script', cursive";
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = font;
  const width = Math.ceil(ctx.measureText(signature.text).width) + 80;
  canvas.width = width;
  canvas.height = 340;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(signature.text, 40, 150);
  // flourish under the name
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(60, 285);
  ctx.quadraticCurveTo(width * 0.55, 235, width - 40, 262);
  ctx.stroke();
  return canvas.toDataURL("image/png");
}

export async function makeSignatures() {
  // wait for the web font, but never block the page for long if it fails
  await Promise.race([
    document.fonts.load("700 220px 'Caveat'", signature.text),
    new Promise((r) => setTimeout(r, 2500)),
  ]).catch(() => {});
  sig.white = draw("#ffffff");
  sig.gold = draw("#e9d6aa");
  sig.ink = draw("#1d2547");
}
