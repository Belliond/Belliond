// generate.mjs — README profil, kartu "developer profile" tema terminal.
//
// Output: satu SVG utuh (assets/profile.svg). GitHub menampilkan SVG lewat
// <img>, jadi tidak ada JS/CSS halaman: semua gerak memakai SMIL.
//
// Efek ngetik: teks perintah di-reveal karakter demi karakter dengan
// clipPath yang lebarnya beranimasi (calcMode="discrete"), bukan filter.
//
// Anggaran performa (penting — SVG ini dibuka di HP):
//   • nol filter (feTurbulence/feDisplacementMap sangat mahal)
//   • setiap elemen berbagi dur / repeatCount yang sama → satu timeline, tetap
//     sinkron tanpa begin berantai
//   • hanya ~20 animasi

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
  bar: "#16211c",
  edge: "#243730",
  text: "#cfe9dd",
  out: "#9fc4b6",
  name: "#eafff6",
  dim: "#6f9384",
  green: "#66d9a4",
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
const WIN = { x: 50, y: 44, w: 800, h: 472, r: 12 };
const BAR = 40; // tinggi title bar
const FS = 15; // font-size terminal
const CW = 9.0; // lebar 1 karakter Space Mono @ FS (≈0.6em)
const LH = 28; // tinggi baris
const X0 = WIN.x + 30; // teks kiri  → 80
const Y0 = WIN.y + BAR + 46; // baseline baris pertama → 130

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const lastDate = new Date(`${contrib.cells.map((c) => c.date).sort().at(-1)}T00:00:00Z`);
const LAST = `${String(lastDate.getUTCDate()).padStart(2, "0")} ${MONTHS[lastDate.getUTCMonth()]} ${lastDate.getUTCFullYear()}`;

/* ─────────────────────── ISI TERMINAL ─────────────────────── */
const CMDS = [
  { cmd: "whoami", out: "Krisna D. Cristian", kind: "name", gap: 1.0 },
  { cmd: "cat role.txt", out: "CS student · builds open-source web tools", kind: "text", gap: 1.0 },
  { cmd: "ls stack/", out: "typescript  nextjs  supabase  node", kind: "text", gap: 1.0 },
  {
    cmd: "./contributions",
    out: `${contrib.total} contributions · ${contrib.active} active days · best streak ${contrib.best}`,
    kind: "text",
    gap: 2.4,
    grid: true,
  },
  { cmd: "cat links.txt", out: "github.com/Belliond", kind: "link", gap: 0 },
];

/* ─────────────────────── TIMELINE (detik) ─────────────────────── */
const CHAR_T = 0.11; // kecepatan ketik (detik/karakter)
const T_START = 0.8; // jeda sebelum ketikan pertama
const GAP_CMD = 0.35; // jeda perintah → hasil
const END_PAUSE = 2.4; // jeda sebelum loop ulang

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

// Reveal perintah: width 0 → n·CW, satu karakter per langkah (discrete).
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

// Muncul seketika di waktu t (opacity 0 → 1), tetap tampil sampai loop ulang.
function popAnim(t) {
  return `<animate attributeName="opacity" calcMode="discrete" dur="${T_LOOP}s" repeatCount="indefinite" keyTimes="0;${F(frac(t))};1" values="0;1;1"/>`;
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

/* ─────────────────────── RENDER ─────────────────────── */
function titleBar() {
  const { x, y, w } = WIN;
  return `
  <path d="M${x},${y + BAR} V${y + 12} Q${x},${y} ${x + 12},${y} H${x + w - 12} Q${x + w},${y} ${x + w},${y + 12} V${y + BAR} Z" fill="${T.bar}"/>
  <circle cx="${x + 22}" cy="${y + 20}" r="6" fill="${T.red}"/>
  <circle cx="${x + 40}" cy="${y + 20}" r="6" fill="${T.yellow}"/>
  <circle cx="${x + 58}" cy="${y + 20}" r="6" fill="${T.dot}"/>
  <text x="${x + w / 2}" y="${y + 25}" text-anchor="middle" font-family='${FF_MONO}' font-size="12" fill="${T.dim}" letter-spacing="0.5">krisna@github: ~</text>
  <circle cx="${x + w - 24}" cy="${y + 20}" r="4" fill="${T.green}">
    <animate attributeName="opacity" dur="2s" repeatCount="indefinite" values="1;0.25;1"/>
  </circle>
  <line x1="${x}" y1="${y + BAR}" x2="${x + w}" y2="${y + BAR}" stroke="${T.edge}" stroke-width="1"/>`;
}

function clipDefs() {
  return CMDS.map(
    (c, i) =>
      `<clipPath id="type-${i}"><rect x="${X0 + 2 * CW}" y="${c.yCmd - 16}" width="0" height="24">${typeAnim(c)}</rect></clipPath>`,
  ).join("\n    ");
}

function body() {
  let out = "";
  CMDS.forEach((c, i) => {
    const n = c.cmd.length;
    out += `
  <text x="${X0}" y="${c.yCmd}" opacity="0" font-family='${FF_MONO}' font-size="${FS}" font-weight="700" fill="${T.green}">$${popAnim(c.tStart)}</text>
  <text x="${X0 + 2 * CW}" y="${c.yCmd}" clip-path="url(#type-${i})" font-family='${FF_MONO}' font-size="${FS}" textLength="${n * CW}" lengthAdjust="spacingAndGlyphs" fill="${T.name}">${esc(c.cmd)}</text>
  <text x="${X0}" y="${c.yOut}" opacity="0" font-family='${FF_MONO}' font-size="${FS}" font-weight="${c.kind === "name" ? 700 : 400}" fill="${c.kind === "name" ? T.name : c.kind === "link" ? T.green : T.out}">${esc(c.out)}${popAnim(c.tOut)}</text>`;

    if (c.grid) {
      const cols = 30;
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
  <text x="${X0}" y="${WIN.y + WIN.h - 20}" font-family='${FF_MONO}' font-size="11" fill="${T.dim}" letter-spacing="0.4"># snapshot ${LAST} · refreshed hourly by GitHub Actions</text>`;
  return out;
}

const WINDOW = `
  <rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" rx="${WIN.r}" fill="${T.win}"/>
  ${titleBar()}
  <rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" rx="${WIN.r}" fill="none" stroke="${T.edge}" stroke-width="2"/>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Krisna D. Cristian — terminal-style developer profile card">
<defs>
  ${FONT_DEFS}
  <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
    <path d="M24 0 H0 V24" fill="none" stroke="${T.green}" stroke-width="1" opacity="0.05"/>
  </pattern>
  <radialGradient id="glow" cx="0.5" cy="0.3" r="0.8">
    <stop offset="0%" stop-color="${T.green}" stop-opacity="0.06"/>
    <stop offset="100%" stop-color="${T.green}" stop-opacity="0"/>
  </radialGradient>
  <clipPath id="cardClip"><rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" rx="${WIN.r}"/></clipPath>
    ${clipDefs()}
</defs>

<rect width="${W}" height="${H}" fill="${T.bg}"/>
<rect width="${W}" height="${H}" fill="url(#grid)"/>
<rect width="${W}" height="${H}" fill="url(#glow)"/>

${WINDOW}
<g clip-path="url(#cardClip)">
${body()}
</g>
${CURSOR}
</svg>
`;

mkdirSync("assets", { recursive: true });
const output = svg.replace(/[ \t]+$/gm, "");
writeFileSync("assets/profile.svg", output);

const kb = Math.round(Buffer.byteLength(output) / 1024);
const anims = (output.match(/<animate\b/g) || []).length;
console.log("✓ assets/profile.svg", `${W}x${H}`, `· ${kb} KB`);
console.log("  loop:", T_LOOP + "s", "·", anims, "animations ·", CMDS.length, "baris perintah");
