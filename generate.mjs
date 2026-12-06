// generate.mjs — README profil, kartu "developer profile" tema terminal.
//
// Output: satu SVG utuh (assets/profile.svg). GitHub menampilkan SVG lewat
// <img>, jadi tidak ada JS/CSS halaman: semua gerak memakai SMIL.
//
// Tata letak: sidebar ala neofetch (logo ASCII + identitas) di kiri, terminal
// yang mengetik sendiri di kanan. Efek ngetik: teks perintah di-reveal
// karakter demi karakter lewat clipPath beranimasi (calcMode="discrete").
//
// Anggaran performa (penting — SVG ini dibuka di HP):
//   • nol filter (feTurbulence/feDisplacementMap sangat mahal)
//   • semua animasi berbagi dur / repeatCount → satu timeline, tetap sinkron
//   • <30 animasi, <200 KB

import { writeFileSync, readFileSync, mkdirSync } from "node:fs";

const contrib = JSON.parse(readFileSync("contrib.json", "utf8"));

/* ─────────────────────── FONT (base64) ─────────────────────── */
const FONT_MONO400 = readFileSync("_fonts/mono400.woff2").toString("base64");
const FONT_MONO700 = readFileSync("_fonts/mono700.woff2").toString("base64");
const FF_MONO = `"Space Mono","Courier New",Consolas,monospace`;
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const FONT_DEFS = `<style>
    @font-face{font-family:"Space Mono";src:url(data:font/woff2;base64,${FONT_MONO400}) format("woff2");font-weight:400;font-display:block;}
    @font-face{font-family:"Space Mono";src:url(data:font/woff2;base64,${FONT_MONO700}) format("woff2");font-weight:700;font-display:block;}
  </style>`;

/* ─────────────────────── TOKEN ─────────────────────── */
const T = {
  bg: "#0a0f0d",
  win: "#0c1210",
  side: "#091210",
  bar: "#16211c",
  edge: "#243730",
  text: "#cfe9dd",
  out: "#9fc4b6",
  name: "#eafff6",
  dim: "#6f9384",
  green: "#66d9a4",
  cyan: "#7fd6e6",
  amber: "#f2c97d",
  deep: "#1f5c46",
  red: "#ff5f57",
  yellow: "#febc2e",
  dot: "#28c840",
};

const mix = (a, b, t) => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sa, sb) => Math.round(sa * (1 - t) + sb * t);
  return `#${(
    (ch((pa >> 16) & 255, (pb >> 16) & 255) << 16) |
    (ch((pa >> 8) & 255, (pb >> 8) & 255) << 8) |
    ch(pa & 255, pb & 255)
  )
    .toString(16)
    .padStart(6, "0")}`;
};

/* ─────────────────────── GEOMETRI ─────────────────────── */
const W = 900;
const H = 560;
const WIN = { x: 40, y: 40, w: 820, h: 480, r: 14 };
const BAR = 40; // tinggi title bar
const SIDE_W = 244; // lebar sidebar kiri
const DIV_X = WIN.x + SIDE_W; // 284
const X0 = DIV_X + 30; // 314 — teks terminal kiri
const Y0 = WIN.y + BAR + 44; // 124 — baseline baris pertama
const FS = 15; // font-size terminal
const CW = 9.0; // lebar 1 karakter Space Mono @ FS (≈0.6em)
const LH = 28; // tinggi baris

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const lastDate = new Date(`${contrib.cells.map((c) => c.date).sort().at(-1)}T00:00:00Z`);
const LAST = `${String(lastDate.getUTCDate()).padStart(2, "0")} ${MONTHS[lastDate.getUTCMonth()]} ${lastDate.getUTCFullYear()}`;

// Logo "KD" gaya ASCII, dirender pakai '#' (glyph pasti ada di font mono).
const LOGO = [
  "#   #  #### ",
  "#  #   #   #",
  "###    #   #",
  "#  #   #   #",
  "#   #  #### ",
];

/* ─────────────────────── ISI TERMINAL ─────────────────────── */
const CMDS = [
  { cmd: "whoami", out: "Krisna D. Cristian", kind: "name", gap: 1.0 },
  { cmd: "cat role.txt", out: "CS student · builds open-source web tools", kind: "text", gap: 1.0 },
  { cmd: "ls stack/", out: "typescript  nextjs  supabase  node", kind: "stack", gap: 1.0 },
  {
    cmd: "./contributions",
    out: `${contrib.total} contributions · ${contrib.active} active days · best streak ${contrib.best}`,
    kind: "contrib",
    gap: 2.4,
    grid: true,
  },
  { cmd: "cat links.txt", out: "github.com/Belliond", kind: "link", gap: 0 },
];

/* ─────────────────────── TIMELINE (detik) ─────────────────────── */
const CHAR_T = 0.11;
const T_START = 0.8;
const GAP_CMD = 0.35;
const END_PAUSE = 2.4;

let clock = T_START;
let rowY = Y0;
for (const c of CMDS) {
  c.yCmd = rowY;
  rowY += LH;
  c.yOut = rowY;
  rowY += LH;
  if (c.grid) {
    c.yGrid = rowY;
    rowY += 56 + 24;
  }
  c.tStart = +clock.toFixed(3);
  c.tTypeEnd = +(clock + c.cmd.length * CHAR_T).toFixed(3);
  c.tOut = +(c.tTypeEnd + GAP_CMD).toFixed(3);
  clock = c.tOut + c.gap;
}
const T_LOOP = +(clock + END_PAUSE).toFixed(2);
const frac = (t) => Math.max(0, Math.min(0.99999, t / T_LOOP));
const F = (n) => (+n.toFixed(5)).toString();

function typeAnim(c) {
  const n = c.cmd.length;
  const vals = [0];
  const keys = [0];
  for (let k = 1; k <= n; k++) {
    const f = frac(c.tStart + k * CHAR_T);
    if (f >= 1) break;
    vals.push(+(k * CW).toFixed(2));
    keys.push(+F(f));
  }
  if (keys[keys.length - 1] < 1) {
    vals.push(n * CW);
    keys.push(1);
  }
  return `<animate attributeName="width" calcMode="discrete" dur="${T_LOOP}s" repeatCount="indefinite" keyTimes="${keys.join(";")}" values="${vals.join(";")}"/>`;
}

function popAnim(t) {
  return `<animate attributeName="opacity" calcMode="discrete" dur="${T_LOOP}s" repeatCount="indefinite" keyTimes="0;${F(frac(t))};1" values="0;1;1"/>`;
}

// Output dengan warna sintaks: token stack bergantian, angka kontribusi disorot.
function outInner(c) {
  if (c.kind === "stack") {
    const toks = c.out.split(/\s+/).filter(Boolean);
    const cols = [T.green, T.cyan, T.name];
    return toks.map((tok, i) => `<tspan fill="${cols[i % 3]}">${esc(tok)}</tspan>`).join(" ");
  }
  if (c.kind === "contrib") {
    return c.out
      .split(/(\d+)/)
      .map((seg) => (/^\d+$/.test(seg) ? `<tspan fill="${T.amber}" font-weight="700">${seg}</tspan>` : esc(seg)))
      .join("");
  }
  return esc(c.out);
}

/* ─────────────────────── CURSOR: x & y per karakter ─────────────────────── */
const curX = [`${X0 + 2 * CW}`, `${X0 + 2 * CW}`];
const curXk = ["0", F(frac(CMDS[0].tStart))];
for (const c of CMDS) {
  for (let k = 1; k <= c.cmd.length; k++) {
    const f = frac(c.tStart + k * CHAR_T);
    if (f >= 1) break;
    curX.push(+(X0 + 2 * CW + k * CW).toFixed(2));
    curXk.push(+F(f));
  }
}
curX.push(+(X0 + 2 * CW + CMDS.at(-1).cmd.length * CW).toFixed(2));
curXk.push(1);

const curY = [`${CMDS[0].yCmd - 13}`];
const curYk = ["0"];
for (const c of CMDS) {
  const f = c.tStart / T_LOOP;
  if (f > 0 && f < 1) {
    curY.push(c.yCmd - 13);
    curYk.push(+F(f));
  }
}
curY.push(CMDS.at(-1).yCmd - 13);
curYk.push(1);

const CURSOR = `<rect width="${CW}" height="16" fill="${T.green}">
      <animate attributeName="x" calcMode="discrete" dur="${T_LOOP}s" repeatCount="indefinite" keyTimes="${curXk.join(";")}" values="${curX.join(";")}"/>
      <animate attributeName="y" calcMode="discrete" dur="${T_LOOP}s" repeatCount="indefinite" keyTimes="${curYk.join(";")}" values="${curY.join(";")}"/>
      <animate attributeName="opacity" dur="1s" repeatCount="indefinite" values="1;0;1"/>
    </rect>`;

/* ─────────────────────── SIDEBAR (neofetch) ─────────────────────── */
function sidebar() {
  const x = WIN.x;
  const top = WIN.y + BAR;
  const h = WIN.h - BAR;
  const tx = x + 34;
  const logoY = top + 80;
  let s = `<rect x="${x}" y="${top}" width="${SIDE_W}" height="${h}" fill="${T.side}"/>`;
  LOGO.forEach((row, i) => {
    s += `<text x="${tx}" y="${logoY + i * 20}" font-family='${FF_MONO}' font-size="14" font-weight="700" fill="${T.green}">${esc(row)}</text>`;
  });
  const after = logoY + 5 * 20;
  s += `<line x1="${tx}" y1="${after + 6}" x2="${x + SIDE_W - 30}" y2="${after + 6}" stroke="${T.edge}" stroke-width="1"/>`;
  let y = after + 36;
  s += `<text x="${tx}" y="${y}" font-family='${FF_MONO}' font-size="16" font-weight="700" fill="${T.name}">Krisna D.</text>`;
  y += 22;
  s += `<text x="${tx}" y="${y}" font-family='${FF_MONO}' font-size="16" font-weight="700" fill="${T.name}">Cristian</text>`;
  y += 32;
  s += `<text x="${tx}" y="${y}" font-family='${FF_MONO}' font-size="13" fill="${T.cyan}">@belliond</text>`;
  y += 32;
  s += `<circle cx="${tx + 4}" cy="${y - 4}" r="4" fill="${T.green}"><animate attributeName="opacity" dur="1.6s" repeatCount="indefinite" values="1;0.3;1"/></circle>`;
  s += `<text x="${tx + 16}" y="${y}" font-family='${FF_MONO}' font-size="12" fill="${T.out}">online</text>`;
  y += 28;
  s += `<text x="${tx}" y="${y}" font-family='${FF_MONO}' font-size="12" fill="${T.dim}">Lampung, ID</text>`;
  y += 24;
  s += `<text x="${tx}" y="${y}" font-family='${FF_MONO}' font-size="11" fill="${T.dim}">// white hat</text>`;
  s += `<line x1="${DIV_X}" y1="${top}" x2="${DIV_X}" y2="${top + h}" stroke="${T.edge}" stroke-width="1"/>`;
  return s;
}

/* ─────────────────────── TITLE BAR ─────────────────────── */
function titleBar() {
  const { x, y, w } = WIN;
  return `
  <path d="M${x},${y + BAR} V${y + 14} Q${x},${y} ${x + 14},${y} H${x + w - 14} Q${x + w},${y} ${x + w},${y + 14} V${y + BAR} Z" fill="${T.bar}"/>
  <circle cx="${x + 22}" cy="${y + 20}" r="6" fill="${T.red}"/>
  <circle cx="${x + 40}" cy="${y + 20}" r="6" fill="${T.yellow}"/>
  <circle cx="${x + 58}" cy="${y + 20}" r="6" fill="${T.dot}"/>
  <text x="${x + w / 2}" y="${y + 25}" text-anchor="middle" font-family='${FF_MONO}' font-size="12" fill="${T.dim}" letter-spacing="0.5">krisna@github: ~</text>
  <text x="${x + w - 22}" y="${y + 25}" text-anchor="end" font-family='${FF_MONO}' font-size="11" fill="${T.dim}">zsh</text>
  <line x1="${x}" y1="${y + BAR}" x2="${x + w}" y2="${y + BAR}" stroke="${T.edge}" stroke-width="1"/>`;
}

function clipDefs() {
  return CMDS.map(
    (c, i) =>
      `<clipPath id="type-${i}"><rect x="${X0 + 2 * CW}" y="${c.yCmd - 16}" width="0" height="24">${typeAnim(c)}</rect></clipPath>`,
  ).join("\n    ");
}

/* ─────────────────────── AREA TERMINAL KANAN ─────────────────────── */
function terminal() {
  let out = "";
  CMDS.forEach((c, i) => {
    out += `
  <text x="${X0}" y="${c.yCmd}" opacity="0" font-family='${FF_MONO}' font-size="${FS}" font-weight="700" fill="${T.green}">$${popAnim(c.tStart)}</text>
  <text x="${X0 + 2 * CW}" y="${c.yCmd}" clip-path="url(#type-${i})" font-family='${FF_MONO}' font-size="${FS}" textLength="${c.cmd.length * CW}" lengthAdjust="spacingAndGlyphs" fill="${T.name}">${esc(c.cmd)}</text>
  <text x="${X0}" y="${c.yOut}" opacity="0" font-family='${FF_MONO}' font-size="${FS}" font-weight="${c.kind === "name" ? 700 : 400}" fill="${c.kind === "name" ? T.name : c.kind === "link" ? T.green : T.out}">${outInner(c)}${popAnim(c.tOut)}</text>`;

    if (c.grid) {
      const cols = 20;
      const cell = 6;
      const step = 8;
      const startWeek = Math.max(0, contrib.cols - cols);
      let cells = "";
      for (let j = 0; j < cols && startWeek + j < contrib.cols; j++) {
        for (let d = 0; d < contrib.rows; d++) {
          const level = contrib.matrix[d][startWeek + j];
          const fill = level === 0 ? "#16302a" : mix(T.deep, T.green, level / 4);
          cells += `<rect x="${X0 + j * step}" y="${c.yGrid + d * step}" width="${cell}" height="${cell}" fill="${fill}"/>`;
        }
      }
      out += `
  <g opacity="0">${popAnim(c.tOut + 0.15)}
    ${cells}
  </g>`;
    }
  });

  out += `
  <text x="${X0}" y="${WIN.y + WIN.h - 18}" font-family='${FF_MONO}' font-size="11" fill="${T.dim}" letter-spacing="0.4"># snapshot ${LAST} · refreshed hourly by GitHub Actions</text>`;
  return out;
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Krisna D. Cristian — terminal-style developer profile card">
<defs>
  ${FONT_DEFS}
  <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
    <path d="M24 0 H0 V24" fill="none" stroke="${T.green}" stroke-width="1" opacity="0.05"/>
  </pattern>
  <radialGradient id="glow" cx="0.42" cy="0.3" r="0.8">
    <stop offset="0%" stop-color="${T.green}" stop-opacity="0.07"/>
    <stop offset="100%" stop-color="${T.green}" stop-opacity="0"/>
  </radialGradient>
  <clipPath id="cardClip"><rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" rx="${WIN.r}"/></clipPath>
    ${clipDefs()}
</defs>

<rect width="${W}" height="${H}" fill="${T.bg}"/>
<rect width="${W}" height="${H}" fill="url(#grid)"/>
<rect width="${W}" height="${H}" fill="url(#glow)"/>

<g clip-path="url(#cardClip)">
  <rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" rx="${WIN.r}" fill="${T.win}"/>
  ${sidebar()}
  <rect x="${WIN.x}" y="${WIN.y + BAR}" width="${WIN.w}" height="2" fill="${T.green}" opacity="0.06">
    <animate attributeName="y" dur="7s" repeatCount="indefinite" values="${WIN.y + BAR};${WIN.y + WIN.h};${WIN.y + BAR}"/>
  </rect>
  ${titleBar()}
  ${terminal()}
  ${CURSOR}
</g>

<rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" rx="${WIN.r}" fill="none" stroke="${T.edge}" stroke-width="2"/>
</svg>
`;

mkdirSync("assets", { recursive: true });
const output = svg.replace(/[ \t]+$/gm, "");
writeFileSync("assets/profile.svg", output);

const kb = Math.round(Buffer.byteLength(output) / 1024);
const anims = (output.match(/<animate\b/g) || []).length;
console.log("✓ assets/profile.svg", `${W}x${H}`, `· ${kb} KB`);
console.log("  loop:", T_LOOP + "s", "·", anims, "animations ·", CMDS.length, "baris perintah");