// generate.mjs — README profil: dashboard terminal 4-pane.
//
// Output: satu SVG utuh (assets/profile.svg). GitHub menampilkan SVG lewat
// <img>, jadi tidak ada JS/CSS halaman: semua gerak memakai SMIL.
//
// Satu jendela terminal dibagi ala tmux menjadi 4 pane:
//   0: profile   — identitas
//   1: zsh       — terminal yang mengetik sendiri (SMIL clipPath)
//   2: github    — statistik repo + heatmap kontribusi (dari repos.json)
//   3: stack     — "terminal dalam terminal": logo bahasa dari icons.mjs
//
// Anggaran performa (SVG ini dibuka di HP):
//   • nol filter (feTurbulence/feDisplacementMap mahal)
//   • animasi berbagi satu timeline, <30 animasi, <200 KB

import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { ICONS } from "./icons.mjs";

const contrib = JSON.parse(readFileSync("contrib.json", "utf8"));
const repos = JSON.parse(readFileSync("repos.json", "utf8"));

/* ─────────────────────── FONT (base64) ─────────────────────── */
// Subset: hanya ASCII + "·" (dipakai di kartu) → ~4 KB per bobot, bukan 16 KB.
// Rebuild kalau teks memakai karakter baru:
//   python -m fontTools.subset _fonts/mono400.woff2 --flavor=woff2 \
//     --unicodes="U+0020-007E,U+00B7,U+2013,U+2014,U+2022" -o _fonts/mono400.subset.woff2
const FONT_MONO400 = readFileSync("_fonts/mono400.subset.woff2").toString("base64");
const FONT_MONO700 = readFileSync("_fonts/mono700.subset.woff2").toString("base64");
const FF_MONO = `"Space Mono","Courier New",Consolas,monospace`;
// Contact rows pakai sans yang lebih mudah dibaca; mono kecil terlalu tipis.
const FF_SANS = `Inter,"Segoe UI",system-ui,-apple-system,sans-serif`;
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const FONT_DEFS = `<style>
    @font-face{font-family:"Space Mono";src:url(data:font/woff2;base64,${FONT_MONO400}) format("woff2");font-weight:400;font-display:block;}
    @font-face{font-family:"Space Mono";src:url(data:font/woff2;base64,${FONT_MONO700}) format("woff2");font-weight:700;font-display:block;}
  </style>`;

/* ─────────────────────── TOKEN ─────────────────────── */
const T = {
  bg: "#0a0f0d",
  win: "#0b1210",
  pane: "#0e1714",
  head: "#13211b",
  inner: "#08110e",
  edge: "#22352d",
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
const H = 620;
const WIN = { x: 30, y: 30, w: 840, h: 560, r: 12 };
const BAR = 38; // title bar jendela
const PAD = 14; // padding dalam jendela
const GAP = 12; // jarak antar-pane
const HEAD = 26; // tinggi judul pane
const COL_W = (WIN.w - PAD * 2 - GAP) / 2; // 400
const ROW_H = (WIN.h - BAR - PAD * 2 - GAP) / 2; // 241
const P = {
  a: { x: WIN.x + PAD, y: WIN.y + BAR + PAD, w: COL_W, h: ROW_H },
  b: { x: WIN.x + PAD + COL_W + GAP, y: WIN.y + BAR + PAD, w: COL_W, h: ROW_H },
  c: { x: WIN.x + PAD, y: WIN.y + BAR + PAD + ROW_H + GAP, w: COL_W, h: ROW_H },
  d: { x: WIN.x + PAD + COL_W + GAP, y: WIN.y + BAR + PAD + ROW_H + GAP, w: COL_W, h: ROW_H },
};

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const lastDate = new Date(`${contrib.cells.map((c) => c.date).sort().at(-1)}T00:00:00Z`);
const LAST = `${String(lastDate.getUTCDate()).padStart(2, "0")} ${MONTHS[lastDate.getUTCMonth()]} ${lastDate.getUTCFullYear()}`;

/* ─────────────────────── ISI PANE 1 (zsh) ─────────────────────── */
const CMDS = [
  { cmd: "whoami", out: "krisna d. cristian", kind: "name", typo: { at: 4, ch: "n" } },
  { cmd: "cat focus.txt", out: "web · ai · security", kind: "text", typo: { at: 5, ch: "i" } },
  { cmd: "git log -1", out: "building in public · 2025", kind: "text", typo: { at: 5, ch: "i" } },
  { cmd: "cat status.txt", out: "open to collaborate", kind: "text", typo: { at: 5, ch: "y" } },
];

const FS = 13.5; // font terminal
const CW = 8.1; // lebar 1 karakter Space Mono @ FS (≈0.6em)
const LH = 26; // tinggi baris
const BX = P.b.x + 16; // teks kiri pane zsh
const BY0 = P.b.y + HEAD + 24; // baseline baris pertama

/* ─────────────────────── TIMELINE (detik) ─────────────────────── */
const CHAR_T = 0.1;
const T_START = 0.7;
const GAP_CMD = 0.3;
const GAP_CMD_NEXT = 0.65;
const END_PAUSE = 2.2;
const TYPO_HOLD = 0.5; // salah ketik nampang dulu
const TYPO_DEL = 0.28; // jeda hapus → ketik ulang yang benar

const X_START = BX + 2 * CW;

// Satu daftar event per perintah menggerakkan lebar reveal DAN posisi kursor,
// supaya keduanya tak melenceng. `w` = lebar reveal (satuan char),
// `cur` = offset kursor (satuan char). Saat salah ketik, lebar TIDAK nambah —
// char salah digambar overlay, jadi koreksinya (lebar mundur lalu maju lagi)
// tampak sebagai hapus + ketik ulang.
function buildEvents(c) {
  const n = c.cmd.length;
  const p = c.typo.at; // posisi char (1-based) yang salah ketik
  const ev = [{ t: c.tStart, w: 0, cur: 0 }];
  for (let k = 1; k < p; k++) ev.push({ t: c.tStart + k * CHAR_T, w: k, cur: k });
  const tWrong = c.tStart + p * CHAR_T;
  ev.push({ t: tWrong, w: p - 1, cur: p }); // char salah muncul, kursor maju
  const tBack = tWrong + TYPO_HOLD;
  ev.push({ t: tBack, w: p - 1, cur: p - 1 }); // hapus: kursor mundur, char hilang
  const tRe = tBack + TYPO_DEL;
  ev.push({ t: tRe, w: p, cur: p }); // ketik ulang yang benar
  for (let k = p + 1; k <= n; k++) ev.push({ t: tRe + (k - p) * CHAR_T, w: k, cur: k });
  c.events = ev;
  c.tTypeEnd = +ev.at(-1).t.toFixed(3);
  c.tShow = +tWrong.toFixed(3);
  c.tHide = +tBack.toFixed(3);
  // Char salah digambar di sel posisi p (overlay), jadi lebar reveal tetap p-1.
  c.badText = c.typo.ch;
  c.badX = +(X_START + (p - 1) * CW).toFixed(2);
}

let clock = T_START;
let rowY = BY0;
for (const c of CMDS) {
  c.yCmd = rowY;
  rowY += LH;
  c.yOut = rowY;
  rowY += LH;
  c.tStart = +clock.toFixed(3);
  buildEvents(c);
  c.tOut = +(c.tTypeEnd + GAP_CMD).toFixed(3);
  clock = c.tOut + GAP_CMD_NEXT;
}
const T_LOOP = +(clock + END_PAUSE).toFixed(2);
const frac = (t) => Math.max(0, Math.min(0.99999, t / T_LOOP));
const F = (n) => (+n.toFixed(5)).toString();

function typeAnim(c) {
  const keys = [0];
  const vals = [0];
  for (const e of c.events) {
    const f = frac(e.t);
    if (f <= keys.at(-1)) continue;
    keys.push(+F(f));
    vals.push(+(e.w * CW).toFixed(2));
  }
  if (keys.at(-1) < 1) {
    keys.push(1);
    vals.push(+(c.cmd.length * CW).toFixed(2));
  }
  return `<animate attributeName="width" calcMode="discrete" dur="${T_LOOP}s" repeatCount="1" fill="freeze" keyTimes="${keys.join(";")}" values="${vals.join(";")}"/>`;
}

// Overlay salah ketik: hanya tampak antara tShow dan tHide.
function typoAnim(c) {
  return `<animate attributeName="opacity" calcMode="discrete" dur="${T_LOOP}s" repeatCount="1" fill="freeze" keyTimes="0;${F(frac(c.tShow))};${F(frac(c.tHide))};1" values="0;1;0;0"/>`;
}

function popAnim(t) {
  return `<animate attributeName="opacity" calcMode="discrete" dur="${T_LOOP}s" repeatCount="1" fill="freeze" keyTimes="0;${F(frac(t))};1" values="0;1;1"/>`;
}

/* ─────────────────────── KURSOR ─────────────────────── */
const cursorX = [X_START];
const cursorXk = [0];
for (const c of CMDS) {
  for (const e of c.events) {
    const f = frac(e.t);
    if (f <= cursorXk.at(-1)) continue;
    cursorX.push(+(X_START + e.cur * CW).toFixed(2));
    cursorXk.push(+F(f));
  }
}
cursorX.push(+(X_START + CMDS.at(-1).cmd.length * CW).toFixed(2));
cursorXk.push(1);

const yFor = (c) => +(c.yCmd - 12).toFixed(2);
const cursorY = [yFor(CMDS[0])];
const cursorYk = [0];
for (const c of CMDS) {
  const f = frac(c.tStart);
  if (f > 0) {
    cursorY.push(yFor(c));
    cursorYk.push(+F(f));
  }
}
cursorY.push(yFor(CMDS.at(-1)));
cursorYk.push(1);

const CURSOR = `<rect width="${CW}" height="15" rx="1" fill="${T.green}">
      <animate attributeName="x" calcMode="discrete" dur="${T_LOOP}s" repeatCount="1" fill="freeze" keyTimes="${cursorXk.join(";")}" values="${cursorX.join(";")}"/>
      <animate attributeName="y" calcMode="discrete" dur="${T_LOOP}s" repeatCount="1" fill="freeze" keyTimes="${cursorYk.join(";")}" values="${cursorY.join(";")}"/>
      <animate attributeName="opacity" dur="1.1s" repeatCount="3" fill="freeze" values="1;0;1"/>
    </rect>`;

/* ─────────────────────── FRAME PANE ─────────────────────── */
function paneFrame(p, title) {
  const r = 8;
  return `
  <rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${r}" fill="${T.pane}" stroke="${T.edge}" stroke-width="1"/>
  <path d="M${p.x},${p.y + HEAD} V${p.y + r} Q${p.x},${p.y} ${p.x + r},${p.y} H${p.x + p.w - r} Q${p.x + p.w},${p.y} ${p.x + p.w},${p.y + r} V${p.y + HEAD} Z" fill="${T.head}"/>
  <line x1="${p.x}" y1="${p.y + HEAD}" x2="${p.x + p.w}" y2="${p.y + HEAD}" stroke="${T.edge}" stroke-width="1"/>
  <circle cx="${p.x + 13}" cy="${p.y + 13}" r="3" fill="${T.green}"/>
  <text x="${p.x + 23}" y="${p.y + 17.5}" font-family='${FF_MONO}' font-size="10.5" fill="${T.dim}" letter-spacing="0.8">${esc(title)}</text>`;
}

/* ─────────────────────── PANE 0: PROFILE ─────────────────────── */
const CONTACTS = [
  ["Instagram", "@beelliond"],
  ["Gmail", "virst132109@gmail.com"],
  ["LinkedIn", "Krisna Dwi Cristian"],
  ["WhatsApp", "081377753182"],
];

function contactRow(x, y, iconName, label) {
  const icon = ICONS[iconName];
  const size = 14;
  const scale = size / 24;
  return `
  <g transform="translate(${x},${y - 11}) scale(${scale})"><path d="${icon.d}" fill="${icon.color}"/></g>
  <text x="${x + 22}" y="${y}" font-family='${FF_SANS}' font-size="12.5" font-weight="600" fill="${T.text}">${esc(label)}</text>`;
}

function paneProfile() {
  const p = P.a;
  const ax = p.x + 20;
  const nameY = p.y + HEAD + 30;
  let s = paneFrame(p, "0: profile");
  s += `
  <text x="${ax}" y="${nameY}" font-family='${FF_MONO}' font-size="21" font-weight="700" fill="${T.name}">Krisna D. Cristian</text>
  <text x="${ax}" y="${nameY + 22}" font-family='${FF_MONO}' font-size="13" fill="${T.cyan}">@belliond</text>
  <circle cx="${p.x + p.w - 62}" cy="${nameY + 17}" r="3.5" fill="${T.green}">
    <animate attributeName="opacity" dur="1.8s" repeatCount="2" fill="freeze" values="1;0.25;1"/>
  </circle>
  <text x="${p.x + p.w - 52}" y="${nameY + 22}" font-family='${FF_MONO}' font-size="11" fill="${T.out}">online</text>
  <text x="${ax}" y="${nameY + 46}" font-family='${FF_MONO}' font-size="12" fill="${T.out}">Informatics Engineering Student</text>
  <line x1="${ax}" y1="${nameY + 60}" x2="${p.x + p.w - 20}" y2="${nameY + 60}" stroke="${T.edge}" stroke-width="1"/>`;
  CONTACTS.forEach(([icon, label], i) => {
    s += contactRow(ax, nameY + 82 + i * 22, icon, label);
  });
  s += `
  <text x="${ax}" y="${p.y + p.h - 16}" font-family='${FF_MONO}' font-size="11" fill="${T.green}">github.com/Belliond</text>
  <text x="${p.x + p.w - 20}" y="${p.y + p.h - 16}" text-anchor="end" font-family='${FF_MONO}' font-size="11" fill="${T.dim}">since ${repos.created.slice(0, 4)}</text>`;
  return s;
}

/* ─────────────────────── PANE 1: ZSH (ngetik) ─────────────────────── */
function paneZsh() {
  let out = paneFrame(P.b, "1: zsh");
  CMDS.forEach((c, i) => {
    out += `
  <text x="${BX}" y="${c.yCmd}" opacity="0" font-family='${FF_MONO}' font-size="${FS}" font-weight="700" fill="${T.green}">$${popAnim(c.tStart)}</text>
  <text x="${X_START}" y="${c.yCmd}" clip-path="url(#type-${i})" font-family='${FF_MONO}' font-size="${FS}" textLength="${(c.cmd.length * CW).toFixed(2)}" lengthAdjust="spacingAndGlyphs" fill="${T.name}">${esc(c.cmd)}</text>
  <text x="${c.badX}" y="${c.yCmd}" font-family='${FF_MONO}' font-size="${FS}" textLength="${CW.toFixed(2)}" lengthAdjust="spacingAndGlyphs" fill="${T.red}" opacity="0">${esc(c.badText)}${typoAnim(c)}</text>
  <text x="${X_START}" y="${c.yOut}" opacity="0" font-family='${FF_MONO}' font-size="${FS}" font-weight="${c.kind === "name" ? 700 : 400}" fill="${c.kind === "name" ? T.name : T.out}">${esc(c.out)}${popAnim(c.tOut)}</text>`;
  });
  return out;
}

function clipDefs() {
  return CMDS.map(
    (c, i) =>
      `<clipPath id="type-${i}"><rect x="${X_START}" y="${c.yCmd - 15}" width="0" height="22">${typeAnim(c)}</rect></clipPath>`,
  ).join("\n    ");
}

/* ─────────────────────── PANE 2: GITHUB ─────────────────────── */
function paneGithub() {
  const p = P.c;
  const x1 = p.x + 18;
  const x2 = p.x + p.w / 2 + 6;
  const y1 = p.y + HEAD + 36;
  const y2 = y1 + 50;
  const cell = (x, y, value, label) => `
  <text x="${x}" y="${y}" font-family='${FF_MONO}' font-size="21" font-weight="700" fill="${T.amber}">${value}</text>
  <text x="${x}" y="${y + 15}" font-family='${FF_MONO}' font-size="10" fill="${T.dim}" letter-spacing="0.7">${label}</text>`;

  let s = paneFrame(p, "2: github");
  s += cell(x1, y1, repos.repos, "PUBLIC REPOS");
  s += cell(x2, y1, repos.stars, "STARS EARNED");
  s += cell(x1, y2, repos.followers, "FOLLOWERS");
  s += cell(x2, y2, repos.following, "FOLLOWING");
  s += `
  <line x1="${x1}" y1="${y2 + 26}" x2="${p.x + p.w - 18}" y2="${y2 + 26}" stroke="${T.edge}" stroke-width="1"/>`;

  const divY = y2 + 26;
  s += `
  <text x="${x1}" y="${divY + 20}" font-family='${FF_MONO}' font-size="11" fill="${T.out}"><tspan fill="${T.amber}" font-weight="700">${contrib.total}</tspan> contributions · <tspan fill="${T.amber}" font-weight="700">${contrib.active}</tspan> active days</text>`;

  // mini heatmap: satu <path> per level → 5 node, bukan 336 <rect>.
  const cols = Math.min(48, contrib.cols);
  const cellSize = 5;
  const step = 7;
  const startWeek = Math.max(0, contrib.cols - cols);
  const gx = x1;
  const gy = divY + 28;
  const heat = Array.from({ length: 5 }, () => "");
  for (let j = 0; j < cols; j++) {
    for (let d = 0; d < contrib.rows; d++) {
      const level = contrib.matrix[d][startWeek + j];
      heat[level] += `M${gx + j * step} ${gy + d * step}h${cellSize}v${cellSize}h-${cellSize}z`;
    }
  }
  heat.forEach((d, level) => {
    if (!d) return;
    s += `<path d="${d}" fill="${level === 0 ? "#16302a" : mix(T.deep, T.green, level / 4)}"/>`;
  });
  s += `
  <text x="${p.x + p.w - 18}" y="${p.y + p.h - 8}" text-anchor="end" font-family='${FF_MONO}' font-size="9" fill="${T.dim}">${LAST}</text>`;
  return s;
}

/* ─────────────────────── PANE 3: STACK (terminal dalam terminal) ─────────────────────── */
function paneStack() {
  const p = P.d;
  const ix = p.x + 14;
  const iy = p.y + HEAD + 14;
  const iw = p.w - 28;
  const ih = p.h - HEAD - 28;
  const innerBar = 22;
  let s = paneFrame(p, "3: stack");

  // jendela terminal di dalam pane
  s += `
  <rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" rx="8" fill="${T.inner}" stroke="${T.edge}" stroke-width="1"/>
  <path d="M${ix},${iy + innerBar} V${iy + 8} Q${ix},${iy} ${ix + 8},${iy} H${ix + iw - 8} Q${ix + iw},${iy} ${ix + iw},${iy + 8} V${iy + innerBar} Z" fill="${T.head}"/>
  <line x1="${ix}" y1="${iy + innerBar}" x2="${ix + iw}" y2="${iy + innerBar}" stroke="${T.edge}" stroke-width="1"/>
  <circle cx="${ix + 13}" cy="${iy + 11}" r="3" fill="${T.red}"/>
  <circle cx="${ix + 24}" cy="${iy + 11}" r="3" fill="${T.yellow}"/>
  <circle cx="${ix + 35}" cy="${iy + 11}" r="3" fill="${T.dot}"/>
  <text x="${ix + iw / 2}" y="${iy + 15}" text-anchor="middle" font-family='${FF_MONO}' font-size="10" fill="${T.dim}" letter-spacing="0.6">tech ~/repos</text>`;

  // Semua teknologi yang terdeteksi (bahasa + Supabase/PostgreSQL/Actions),
  // dalam grid 4 kolom; baris menyesuaikan jumlah.
  const tech = repos.tech;
  const cols = 4;
  const rows = Math.max(1, Math.ceil(tech.length / cols));
  const contentTop = iy + innerBar;
  const contentH = ih - innerBar;
  const cellW = iw / cols;
  const rowH = contentH / rows;
  const iconSize = Math.min(26, Math.max(16, rowH - 22));
  const scale = iconSize / 24;
  const lastRow = tech.length % cols;
  const lastRowOffset = lastRow ? ((cols - lastRow) / 2) * cellW : 0;
  tech.forEach((name, i) => {
    const row = Math.floor(i / cols);
    const cx = ix + cellW * ((i % cols) + 0.5) + (row === rows - 1 ? lastRowOffset : 0);
    const iconTop = contentTop + rowH * (row + 0.5) - iconSize / 2 - 4;
    const icon = ICONS[name];
    if (icon) {
      s += `
  <g transform="translate(${(cx - iconSize / 2).toFixed(2)},${iconTop.toFixed(2)}) scale(${scale})">
    <path d="${icon.d}" fill="${icon.color}"/>
  </g>`;
    } else {
      // Fallback kalau nanti ada teknologi baru tanpa logo: inisial dalam kotak.
      s += `
  <rect x="${(cx - 9).toFixed(2)}" y="${iconTop.toFixed(2)}" width="18" height="${iconSize.toFixed(2)}" rx="4" fill="none" stroke="${T.dim}" stroke-width="1.5"/>
  <text x="${cx.toFixed(2)}" y="${(iconTop + iconSize / 2 + 4).toFixed(2)}" text-anchor="middle" font-family='${FF_MONO}' font-size="11" font-weight="700" fill="${T.dim}">${esc(name[0])}</text>`;
    }
    s += `
  <text x="${cx.toFixed(2)}" y="${(iconTop + iconSize + 12).toFixed(2)}" text-anchor="middle" font-family='${FF_MONO}' font-size="9.5" fill="${T.out}">${esc(name)}</text>`;
  });
  return s;
}

/* ─────────────────────── TITLE BAR ─────────────────────── */
function titleBar() {
  const { x, y, w } = WIN;
  return `
  <path d="M${x},${y + BAR} V${y + 12} Q${x},${y} ${x + 12},${y} H${x + w - 12} Q${x + w},${y} ${x + w},${y + 12} V${y + BAR} Z" fill="${T.head}"/>
  <circle cx="${x + 20}" cy="${y + 19}" r="5.5" fill="${T.red}"/>
  <circle cx="${x + 37}" cy="${y + 19}" r="5.5" fill="${T.yellow}"/>
  <circle cx="${x + 54}" cy="${y + 19}" r="5.5" fill="${T.dot}"/>
  <text x="${x + w / 2}" y="${y + 23}" text-anchor="middle" font-family='${FF_MONO}' font-size="11.5" fill="${T.dim}" letter-spacing="0.5">krisna@github: ~/dashboard</text>
  <text x="${x + w - 18}" y="${y + 23}" text-anchor="end" font-family='${FF_MONO}' font-size="10.5" fill="${T.dim}">tmux 0.1</text>
  <line x1="${x}" y1="${y + BAR}" x2="${x + w}" y2="${y + BAR}" stroke="${T.edge}" stroke-width="1"/>`;
}

/* ─────────────────────── SUSUN SVG ─────────────────────── */
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Krisna D. Cristian — four-pane terminal developer dashboard">
<defs>
  ${FONT_DEFS}
  <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
    <path d="M24 0 H0 V24" fill="none" stroke="${T.green}" stroke-width="1" opacity="0.045"/>
  </pattern>
  <radialGradient id="glow" cx="0.5" cy="0.28" r="0.85">
    <stop offset="0%" stop-color="${T.green}" stop-opacity="0.07"/>
    <stop offset="100%" stop-color="${T.green}" stop-opacity="0"/>
  </radialGradient>
  <clipPath id="winClip"><rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" rx="${WIN.r}"/></clipPath>
  ${clipDefs()}
</defs>

<rect width="${W}" height="${H}" fill="${T.bg}"/>
<rect width="${W}" height="${H}" fill="url(#grid)"/>
<rect width="${W}" height="${H}" fill="url(#glow)"/>

<g clip-path="url(#winClip)">
  <rect x="${WIN.x}" y="${WIN.y}" width="${WIN.w}" height="${WIN.h}" fill="${T.win}"/>
  ${titleBar()}
  ${paneProfile()}
  ${paneZsh()}
  ${paneGithub()}
  ${paneStack()}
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