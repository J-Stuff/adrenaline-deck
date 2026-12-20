// Generates every plugin image from one set of rules, so the icons stay consistent.
//   npm run icons
// Keys are 144x144 with a transparent background (users pick their own key colour), one 8px line
// weight, and every glyph centred and fitting the same 70px circle.
// Colour rule: white = ready, red = record / live, grey = off or unavailable.
// Also writes src/actions/record-frames.ts: the flashing recording frames the plugin draws at runtime.
// The plugin icon must be PNG; it is rendered with headless Firefox if it is installed.
import { mkdirSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const imgs = join(root, "com.jstuff.adrenaline-deck.sdPlugin", "imgs");

const WHITE = "#ffffff", RED = "#e5383b", GREY = "#6e6e78", DARK = "#18181c";
const W = 8;                       // line weight
const g = (n) => +(n * 3.4).toFixed(2);   // glyphs are laid out on a 24-unit grid centred on (0,0)
const R = g(9);                    // ring / arc radius: 30.6, so glyphs reach 34.6 from the centre
const f = (n) => +n.toFixed(2);

const stroke = (c) => `fill="none" stroke="${c}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round"`;
const path = (d, c) => `<path d="${d}" ${stroke(c)}/>`;

// ---- glyph outlines (path data, centred on 0,0) ----
const RING = `M${-R} 0 A${R} ${R} 0 1 0 ${R} 0 A${R} ${R} 0 1 0 ${-R} 0`;
// Counter-clockwise replay arrow: from 9 o'clock round the long way to 12, then a short run into a
// right-angle head at the top left, so neither arm of the head lies along the curve.
const REPLAY = `M${g(-9)} 0 A${R} ${R} 0 1 0 0 ${g(-9)} A${g(9.75)} ${g(9.75)} 0 0 0 ${g(-6.74)} ${g(-6.26)} L${g(-9)} ${g(-4)} M${g(-9)} ${g(-8)} V${g(-4)} H${g(-5)}`;
const HANDS = "M0 -14 V0 L10 6";
const DOWN = "M0 -14 V11 M-9 2 L0 11 L9 2";
const VIEWFINDER = (() => {
  const s = 28, a = 12, k = 7;
  const corner = (x, y) => `M${x * s} ${y * (s - a)} V${y * (s - k)} Q${x * s} ${y * s} ${x * (s - k)} ${y * s} H${x * (s - a)}`;
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)].join(" ");
})();
const LENS = "M-9 0 A9 9 0 1 0 9 0 A9 9 0 1 0 -9 0";
const DOT_R = g(4);

// ---- "disabled" slash, with a real gap cut into the lines underneath ----
// Without a background colour there is nothing to paint a gap with, so the glyph is flattened to
// polylines and every part within GAP of the slash is removed. Cut ends are square, original ends round.
// The slash runs top-right to bottom-left so it misses the replay arrowhead at the top left.
const SLASH = { from: [28, -28], to: [-28, 28] };
const GAP = 3;

function flatten(d) {
  const tokens = d.match(/[A-Za-z]|-?[\d.]+/g);
  const lines = [];
  let cur = null, p = [0, 0], i = 0, cmd;
  const num = () => +tokens[i++];
  const push = (q) => { cur.push(q); p = q; };
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    if (cmd === "M") { cur = []; lines.push(cur); push([num(), num()]); cmd = "L"; }
    else if (cmd === "L") push([num(), num()]);
    else if (cmd === "H") push([num(), p[1]]);
    else if (cmd === "V") push([p[0], num()]);
    else if (cmd === "Q") {
      const c = [num(), num()], e = [num(), num()], s = p;
      for (let t = 1; t <= 12; t++) { const u = t / 12; push([(1 - u) ** 2 * s[0] + 2 * (1 - u) * u * c[0] + u * u * e[0], (1 - u) ** 2 * s[1] + 2 * (1 - u) * u * c[1] + u * u * e[1]]); }
    } else if (cmd === "A") {
      let r = num(); num(); num(); const large = num(), sweep = num(), e = [num(), num()], s = p;
      // SVG endpoint-to-centre conversion, circles only.
      const hx = (s[0] - e[0]) / 2, hy = (s[1] - e[1]) / 2, d2 = hx * hx + hy * hy;
      r = Math.max(r, Math.sqrt(d2));
      let k = Math.sqrt(Math.max(0, (r * r - d2) / d2)); if (large === sweep) k = -k;
      const cx = k * hy + (s[0] + e[0]) / 2, cy = -k * hx + (s[1] + e[1]) / 2;
      const a1 = Math.atan2(s[1] - cy, s[0] - cx);
      let da = Math.atan2(e[1] - cy, e[0] - cx) - a1;
      if (sweep && da < 0) da += 2 * Math.PI;
      if (!sweep && da > 0) da -= 2 * Math.PI;
      const n = Math.ceil(Math.abs(da) / (Math.PI / 90));
      for (let t = 1; t <= n; t++) { const a = a1 + (da * t) / n; push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    } else throw new Error(`unsupported path command ${cmd}`);
  }
  return lines;
}

// Distance from a point to the nearest segment of some polylines.
function distTo(obstacles) {
  const segs = obstacles.flatMap((l) => l.slice(1).map((b, i) => [l[i], b]));
  return ([x, y]) => Math.min(...segs.map(([[ax, ay], [bx, by]]) => {
    const len = Math.hypot(bx - ax, by - ay) || 1e-9, ux = (bx - ax) / len, uy = (by - ay) / len;
    const t = Math.max(0, Math.min(len, (x - ax) * ux + (y - ay) * uy));
    return Math.hypot(x - (ax + ux * t), y - (ay + uy * t));
  }));
}

// Splits polylines wherever they come within `half` of the obstacles; returns the pieces outside,
// noting which of their ends were cut.
function cutAround(lines, obstacles, half) {
  const dist = distTo(obstacles);
  // split into ~1px steps so a straight run that passes through the gap is still caught
  lines = lines.map((l) => l.flatMap((b, i) => {
    if (i === 0) return [b];
    const a = l[i - 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n]);
  }));
  const pieces = [];
  for (const line of lines) {
    let piece = null;
    for (let j = 0; j < line.length; j++) {
      const q = line[j], inside = dist(q) < half;
      if (j > 0) {
        // refine the crossing point between the previous and this point by bisection
        const prev = line[j - 1], prevIn = dist(prev) < half;
        if (prevIn !== inside) {
          let lo = 0, hi = 1;
          for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2, pm = [prev[0] + (q[0] - prev[0]) * m, prev[1] + (q[1] - prev[1]) * m]; ((dist(pm) < half) === prevIn ? (lo = m) : (hi = m)); }
          const x = [prev[0] + (q[0] - prev[0]) * hi, prev[1] + (q[1] - prev[1]) * hi];
          if (inside) { piece.pts.push(x); piece.cutEnd = true; pieces.push(piece); piece = null; }
          else piece = { pts: [x], cutStart: true, cutEnd: false };
        }
      }
      if (!inside) {
        if (!piece) piece = { pts: [], cutStart: false, cutEnd: false };
        piece.pts.push(q);
      }
    }
    if (piece) pieces.push(piece);
  }
  return pieces.filter((p) => p.pts.length > 1);
}

const drawPieces = (pieces, c) => pieces.map((p) => {
  const d = "M" + p.pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L");
  const caps = [!p.cutStart && p.pts[0], !p.cutEnd && p.pts[p.pts.length - 1]].filter(Boolean)
    .map(([x, y]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${W / 2}" fill="${c}"/>`).join("");
  return `<path d="${d}" fill="none" stroke="${c}" stroke-width="${W}" stroke-linecap="butt" stroke-linejoin="round"/>${caps}`;
}).join("");

// `outer` is cut where the slash crosses it. `inner` (small, centred) stays whole; with
// SLASH_STYLE "under" the slash is broken around it instead, otherwise the slash is drawn over it.
const SLASH_STYLE = "under";
function slashed(outer, inner, c) {
  const half = W / 2 + GAP + W / 2;
  const slash = [[SLASH.from, SLASH.to]];
  const innerLines = flatten(inner);
  const slashDrawn = SLASH_STYLE === "under"
    ? drawPieces(cutAround(slash, innerLines, half), c)
    : `<path d="M${SLASH.from.join(" ")} L${SLASH.to.join(" ")}" ${stroke(c)}/>`;
  return drawPieces(cutAround(flatten(outer), slash, half), c) + path(inner, c) + slashDrawn;
}

// ---- glyphs ----
const glyphs = {
  record: (ring, dot) => path(RING, ring) + (dot ? `<circle r="${DOT_R}" fill="${dot}"/>` : ""),
  replay: (arc, hands = arc) => path(REPLAY, arc) + path(HANDS, hands),
  save: (c) => path(REPLAY, c) + path(DOWN, c),
  saveDisabled: (c) => slashed(REPLAY, DOWN, c),
  screenshot: (c) => path(VIEWFINDER, c) + path(LENS, c),
  brand: (arc, dot) => path(REPLAY, arc) + `<circle r="${g(3.5)}" fill="${dot}"/>`,
};

// Key image: transparent 144 square, glyph centred.
const key = (body, extra = "") => `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><g transform="translate(72 72)">${body}</g>${extra}</svg>`;
// List / category icon: white on transparent, cropped to the glyph so it reads at 20px.
const list = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="-42 -42 84 84">${body}</svg>\n`;

const files = {
  "plugin/category.svg": list(glyphs.brand(WHITE, WHITE)),
  "actions/record/icon.svg": list(glyphs.record(WHITE, WHITE)),
  "actions/record/key-idle.svg": key(glyphs.record(WHITE, RED)) + "\n",
  "actions/record/key-recording.svg": key(glyphs.record(RED, RED)) + "\n",
  "actions/toggle-replay/icon.svg": list(glyphs.replay(WHITE)),
  "actions/toggle-replay/key-on.svg": key(glyphs.replay(RED, WHITE)) + "\n",
  "actions/toggle-replay/key-off.svg": key(glyphs.replay(GREY)) + "\n",
  "actions/save-replay/icon.svg": list(glyphs.save(WHITE)),
  "actions/save-replay/key.svg": key(glyphs.save(WHITE)) + "\n",
  "actions/save-replay/key-disabled.svg": key(glyphs.saveDisabled(GREY)) + "\n",
  "actions/screenshot/icon.svg": list(glyphs.screenshot(WHITE)),
  "actions/screenshot/key.svg": key(glyphs.screenshot(WHITE)) + "\n",
};
for (const [p, body] of Object.entries(files)) {
  const out = join(imgs, p);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, body);
}
console.log(`wrote ${Object.keys(files).length} SVGs`);

// Recording frames: the ring never moves; the REC dot flashes and the time sits in the space below it.
const timeText = `<text x="72" y="135" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="700" fill="${WHITE}">\${time}</text>`;
writeFileSync(join(root, "src", "actions", "record-frames.ts"), `// Generated by scripts/icons.mjs (npm run icons); do not edit by hand.

/** Key image while recording: centred red ring, REC dot shown when \`lampOn\`, elapsed time below. */
export function recordingFrame(lampOn: boolean, time: string): string {
	const svg = lampOn
		? \`${key(glyphs.record(RED, RED), timeText)}\`
		: \`${key(glyphs.record(RED, null), timeText)}\`;
	return \`data:image/svg+xml;charset=utf8,\${svg}\`;
}
`);
console.log("wrote src/actions/record-frames.ts");

// README previews: each key state on a black rounded key, since the real images are transparent and
// would vanish on GitHub's light theme. The recording tile flashes like the real key (SVG animation).
const tile = (body, extra = "") => `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" rx="22" fill="#000"/><g transform="translate(72 72)">${body}</g>${extra}</svg>\n`;
const blink = `<circle r="${DOT_R}" fill="${RED}"><animate attributeName="opacity" values="1;0" dur="1s" calcMode="discrete" repeatCount="indefinite"/></circle>`;
const docs = {
  "record-idle": tile(glyphs.record(WHITE, RED)),
  "record-recording": tile(glyphs.record(RED, null) + blink, timeText.replace("${time}", "1:23")),
  "replay-on": tile(glyphs.replay(RED, WHITE)),
  "replay-off": tile(glyphs.replay(GREY)),
  "save": tile(glyphs.save(WHITE)),
  "save-off": tile(glyphs.saveDisabled(GREY)),
  "screenshot": tile(glyphs.screenshot(WHITE)),
};
mkdirSync(join(root, "docs", "keys"), { recursive: true });
for (const [n, body] of Object.entries(docs)) writeFileSync(join(root, "docs", "keys", `${n}.svg`), body);
console.log(`wrote ${Object.keys(docs).length} README previews in docs/keys`);

// Plugin icon (PNG required, shown in the plugin list and marketplace): replay arrow with a red dot on dark.
const brandSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${DARK}"/><g transform="translate(72 72) scale(1.25)">${glyphs.brand(WHITE, RED)}</g></svg>`;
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
      execFileSync(firefox, ["--headless", "-no-remote", "-profile", join(tmp, `p${size}`), "--screenshot", join(imgs, "plugin", name), `--window-size=${size},${size}`, pathToFileURL(html).href], { stdio: "ignore", timeout: 60000 });
    }
    console.log("rendered plugin/icon.png and icon@2x.png");
  } catch (e) {
    console.log(`plugin icon render failed (${e.code ?? e.message}); plugin/icon.png not updated`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
