// Generates every plugin image from one set of rules, so the icons stay consistent.
//   node scripts/icons.mjs
// Keys: 144x144, dark background, one 8px line weight, glyphs fit a 64px circle.
// Colour rule: white = ready, red = live (recording / replay armed), grey = off or unavailable.
// The plugin icon must be PNG; it is rendered with headless Firefox if it is installed.
import { mkdirSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const imgs = join(dirname(fileURLToPath(import.meta.url)), "..", "com.jstuff.adrenaline-deck.sdPlugin", "imgs");

const BG = "#18181c", WHITE = "#f2f2f5", RED = "#e5383b", GREY = "#5e5e68";
const R = 32, W = 8;          // glyph radius and line weight
const KEY_CY = 64;            // a little above centre, leaving room for the record timer

const line = (c, cap = "round") => `fill="none" stroke="${c}" stroke-width="${W}" stroke-linecap="${cap}" stroke-linejoin="round"`;
const pt = (a, r = R) => [r * Math.cos(a), r * Math.sin(a)];
const f = (n) => +n.toFixed(2);

// Glyphs are drawn around (0,0) and fit within radius R + W/2.
const ring = (c) => `<circle r="${R}" ${line(c)}/>`;
const dot = (c) => `<circle r="14" fill="${c}"/>`;
const stop = (c) => `<rect x="-12" y="-12" width="24" height="24" rx="4" fill="${c}"/>`;

// Counter-clockwise "replay" arc: 270 degrees, open at the top, arrowhead at 1:30 pointing into the gap.
function replayArc(c) {
  const head = -Math.PI / 4, tail = (5 * Math.PI) / 4;
  const [ex, ey] = pt(head), [tx, ty] = pt(tail);
  const d = [Math.sin(head), -Math.cos(head)];            // direction of travel at the head
  const n = [-d[1], d[0]];
  const tip = [ex + d[0] * 15, ey + d[1] * 15];
  const b1 = [ex + n[0] * 11, ey + n[1] * 11], b2 = [ex - n[0] * 11, ey - n[1] * 11];
  return `<path d="M${f(tx)} ${f(ty)} A${R} ${R} 0 1 0 ${f(ex)} ${f(ey)}" ${line(c, "butt")}/>` +
    `<circle cx="${f(tx)}" cy="${f(ty)}" r="${W / 2}" fill="${c}"/>` +
    `<polygon points="${[tip, b1, b2].map((p) => p.map(f).join(",")).join(" ")}" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`;
}
const hands = (c) => `<path d="M0 -16 V0 L11 7" ${line(c)}/>`;
const down = (c) => `<path d="M0 -15 V13 M-10 3 L0 13 L10 3" ${line(c)}/>`;
// Viewfinder corners (same extent as the ring) around a lens.
function viewfinder(c) {
  const s = R, a = 13, k = 7;
  const corner = (sx, sy) => `M${sx * s} ${sy * (s - a)} V${sy * (s - k)} Q${sx * s} ${sy * s} ${sx * (s - k)} ${sy * s} H${sx * (s - a)}`;
  return `<path d="${[corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)].join(" ")}" ${line(c)}/><circle r="10" ${line(c)}/>`;
}

const glyphs = {
  record: (c) => ring(c) + dot(c),
  recording: (c) => ring(c) + stop(c),
  replay: (c) => replayArc(c) + hands(c),
  save: (c) => replayArc(c) + down(c),
  screenshot: (c) => viewfinder(c),
  brand: (c, accent = c) => replayArc(c) + `<circle r="12" fill="${accent}"/>`,
};

// Key image: full 144 square with background, glyph at KEY_CY.
const key = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${BG}"/><g transform="translate(72 ${KEY_CY})">${body}</g></svg>\n`;
// List / category icon: white on transparent, cropped to the glyph so it reads at 20px.
const list = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="-42 -42 84 84">${body}</svg>\n`;

const files = {
  "plugin/category.svg": list(glyphs.brand(WHITE)),
  "actions/record/icon.svg": list(glyphs.record(WHITE)),
  "actions/record/key-idle.svg": key(glyphs.record(WHITE)),
  "actions/record/key-recording.svg": key(glyphs.recording(RED)),
  "actions/toggle-replay/icon.svg": list(glyphs.replay(WHITE)),
  "actions/toggle-replay/key-on.svg": key(glyphs.replay(RED)),
  "actions/toggle-replay/key-off.svg": key(glyphs.replay(GREY)),
  "actions/save-replay/icon.svg": list(glyphs.save(WHITE)),
  "actions/save-replay/key.svg": key(glyphs.save(WHITE)),
  "actions/save-replay/key-disabled.svg": key(glyphs.save(GREY)),
  "actions/screenshot/icon.svg": list(glyphs.screenshot(WHITE)),
  "actions/screenshot/key.svg": key(glyphs.screenshot(WHITE)),
};
for (const [p, body] of Object.entries(files)) {
  const out = join(imgs, p);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, body);
}
console.log(`wrote ${Object.keys(files).length} SVGs`);

// Plugin icon (PNG required): white replay arc with a red dot, centred.
const brandSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${BG}"/><g transform="translate(72 72) scale(1.25)">${glyphs.brand(WHITE, RED)}</g></svg>`;
const firefox = ["C:/Program Files/Mozilla Firefox/firefox.exe", "C:/Program Files (x86)/Mozilla Firefox/firefox.exe"].find(existsSync);
if (!firefox) {
  console.log("Firefox not found: plugin/icon.png not updated");
} else {
  const tmp = mkdtempSync(join(tmpdir(), "adeck-icons-"));
  try {
    writeFileSync(join(tmp, "icon.svg"), brandSvg);
    for (const [name, size] of [["icon.png", 256], ["icon@2x.png", 512]]) {
      const html = join(tmp, `${size}.html`);
      writeFileSync(html, `<html><body style="margin:0;overflow:hidden"><img src="icon.svg" width="${size}" height="${size}" style="display:block"></body></html>`);
      execFileSync(firefox, ["--headless", "-no-remote", "-profile", join(tmp, `p${size}`), "--screenshot", join(imgs, "plugin", name), `--window-size=${size},${size}`, pathToFileURL(html).href], { stdio: "ignore" });
    }
    console.log("rendered plugin/icon.png and icon@2x.png");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
