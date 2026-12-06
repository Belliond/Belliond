// Validate the live GitHub snapshots and the SVG they generated.
import { readFileSync } from "node:fs";
import { ICONS } from "./icons.mjs";

const freshCheck = process.argv.includes("--check-fresh");
const contrib = JSON.parse(readFileSync("contrib.json", "utf8"));
const repos = JSON.parse(readFileSync("repos.json", "utf8"));
const svg = readFileSync("assets/profile.svg", "utf8");
const readme = readFileSync("README.md", "utf8");
const fail = (message) => { throw new Error(message); };

/* ── contribution calendar ── */
if (!Array.isArray(contrib.cells) || contrib.cells.length < 365) fail("Contribution calendar is missing days.");
const sorted = [...contrib.cells].sort((a, b) => a.date.localeCompare(b.date));
const occupied = new Set();
let total = 0, active = 0, best = 0, run = 0, current = 0;
const levels = Array.from({ length: contrib.rows }, () => Array(contrib.cols).fill(null));
const counts = Array.from({ length: contrib.rows }, () => Array(contrib.cols).fill(null));
for (let i = 0; i < sorted.length; i++) {
  const c = sorted[i];
  const day = new Date(`${c.date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date) || Number.isNaN(day.valueOf()) || day.toISOString().slice(0, 10) !== c.date) fail(`Invalid date: ${c.date}`);
  if (i && day - new Date(`${sorted[i - 1].date}T00:00:00Z`) !== 86_400_000) fail(`Calendar gap or duplicate at ${c.date}`);
  if (day.getUTCDay() !== c.dow || c.dow < 0 || c.dow >= contrib.rows || c.week < 0 || c.week >= contrib.cols) fail(`Invalid grid location for ${c.date}`);
  const slot = `${c.dow}:${c.week}`;
  if (occupied.has(slot)) fail(`Duplicate grid location for ${c.date}`);
  occupied.add(slot);
  if (!Number.isSafeInteger(c.count) || c.count < 0 || !Number.isInteger(c.level) || c.level < 0 || c.level > 4) fail(`Invalid contribution values for ${c.date}`);
  levels[c.dow][c.week] = c.level;
  counts[c.dow][c.week] = c.count;
  total += c.count;
  active += Number(c.count > 0);
  run = c.count > 0 ? run + 1 : 0;
  best = Math.max(best, run);
}
for (let r = 0; r < contrib.rows; r++) for (let c = 0; c < contrib.cols; c++) {
  if (levels[r][c] === null) {
    if (contrib.matrix[r][c] !== 0 || contrib.counts[r][c] !== 0) fail(`Unexpected data in empty matrix slot at row ${r}, week ${c}`);
  } else if (contrib.matrix[r][c] !== levels[r][c] || contrib.counts[r][c] !== counts[r][c]) {
    fail(`Matrix mismatch at row ${r}, week ${c}`);
  }
}
for (let i = sorted.length - 1; i >= 0 && sorted[i].count > 0; i--) current++;
if (total !== contrib.total || active !== contrib.active || best !== contrib.best || current !== contrib.cur) fail("Contribution summary does not match daily values.");
if (freshCheck) {
  const age = Math.floor((Date.now() - Date.parse(`${sorted.at(-1).date}T00:00:00Z`)) / 86_400_000);
  if (age < -1 || age > 3) fail(`Contribution data is stale (${sorted.at(-1).date}).`);
}

/* ── repo snapshot ── */
if (repos.user !== "Belliond") fail("repos.json is for the wrong user.");
for (const key of ["repos", "stars", "forks", "followers", "following"]) {
  if (!Number.isSafeInteger(repos[key]) || repos[key] < 0) fail(`repos.json ${key} is invalid.`);
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(repos.created)) fail("repos.json created date is invalid.");
if (!Array.isArray(repos.tech) || !repos.tech.length) fail("repos.json has no technology list.");
for (const name of repos.tech) {
  if (typeof name !== "string" || !name.trim()) fail("repos.json has an invalid technology entry.");
}
for (const icon of ["Instagram", "Gmail", "LinkedIn", "WhatsApp"]) {
  if (!ICONS[icon]) fail(`No inline logo for contact: ${icon}`);
}

/* ── SVG contract ── */
const size = svg.match(/<svg\b[^>]*width="(\d+)"[^>]*height="(\d+)"[^>]*viewBox="([^"]+)"/);
if (!size || size[3] !== `0 0 ${size[1]} ${size[2]}`) fail("SVG dimensions/viewBox are invalid.");
if (size[1] !== "900") fail("Profile card must be 900px wide (README renders it at width=900).");
const height = Number(size[2]);
if (!(height >= 480 && height <= 700)) fail(`Unexpected SVG height ${height}.`);

// 4-pane dashboard: each pane has a title header.
for (const pane of ["0: profile", "1: zsh", "2: github", "3: stack"]) {
  if (!svg.includes(`>${pane}</text>`)) fail(`Missing pane header: ${pane}`);
}
for (const name of repos.tech) {
  if (!svg.includes(`>${name}</text>`)) fail(`Stack pane is missing technology: ${name}`);
}

// Typewriter pane: tiga perintah dengan clipPath beranimasi (calcMode discrete).
const clipIds = [...svg.matchAll(/<clipPath id="type-(\d+)"/g)].map((m) => +m[1]);
if (clipIds.length !== 4 || clipIds.join() !== "0,1,2,3") fail(`Expected 4 typewriter clip paths; found ${clipIds.length}.`);
const typeAnims = [...svg.matchAll(/<animate\b[^>]*attributeName="width"[^>]*calcMode="discrete"[^>]*dur="([\d.]+)s"[^>]*repeatCount="1" fill="freeze"[^>]*keyTimes="([^"]+)"[^>]*values="([^"]+)"\/>/g)];
if (typeAnims.length !== 4) fail(`Expected 4 typewriter reveals; found ${typeAnims.length}.`);
const loop = typeAnims[0][1];
if (!typeAnims.every((a) => a[1] === loop)) fail("Typewriter animations must share one loop duration.");
for (const [, , keys, vals] of typeAnims) {
  const k = keys.split(";").map(Number);
  const v = vals.split(";").map(Number);
  if (k.length !== v.length || k.length < 3) fail("Typewriter keyTimes/values are malformed.");
  if (k[0] !== 0 || k.at(-1) !== 1) fail("Typewriter keyTimes must span 0..1.");
  if (!(Math.max(...v) > 0)) fail("Typewriter reveal never reaches full width.");
  for (let i = 1; i < k.length; i++) if (k[i] <= k[i - 1]) fail("Typewriter keyTimes must increase.");
}

// Copy rules: no location line, no leftover snake effect.
if (/lampung/i.test(svg)) fail("The location line must be removed from the card.");
if (/CS student/i.test(svg)) fail("Old role copy must be replaced with the Informatics Engineering Student line.");
if (svg.includes("snake")) fail("Snake animation must be gone from the card.");

// Performance budget: no filters, few animations.
if (/<filter\b|feTurbulence|feDisplacementMap/.test(svg)) fail("SVG filters are banned: they make the card lag on mobile.");
const anims = [...svg.matchAll(/<animate\b[^>]*>/g)].map((m) => m[0]);
if (anims.length > 30) fail(`Too many animations (${anims.length}); keep the card light for mobile.`);
if (anims.length < 10) fail(`Too few animations (${anims.length}); the card should type itself out.`);
for (const a of anims) {
  if (!/\bdur="/.test(a)) fail("An animation is missing its dur.");
  if (/repeatCount="indefinite"/.test(a)) fail("Animations must play once on open; looping is banned.");
  if (!/repeatCount="[1-9]\d*"/.test(a)) fail("Every animation needs a finite repeatCount.");
  if (!/fill="freeze"/.test(a)) fail("Every animation must freeze on its final frame.");
}
const bytes = Buffer.byteLength(svg);
if (bytes > 150 * 1024) fail(`SVG is ${Math.round(bytes / 1024)} KB; keep it under 150 KB for mobile.`);
const nodes = [...svg.matchAll(/<(?:path|rect|text|g|circle|line|ellipse|polygon|polyline|use)\b/g)].length;
if (nodes > 500) fail(`SVG has ${nodes} drawable nodes; keep it under 500 for smooth rendering.`);

/* ── visible copy ── */
const textContent = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]*>/g, " ").replace(/&(?:amp|lt|gt|quot|apos);/g, " ").trim()).join(" ");
if (/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]|\b(?:kontribusi|hari|streak terbaik|peta|sinyal|sedikit|banyak|yang kupakai|dibangun|diperbaiki|dipakai|teknik informatika|sumatera|dan|dengan)\b/i.test(textContent)) fail("Visible profile copy must be English-only.");
for (const required of ["whoami", "cat focus.txt", "git log -1", "cat status.txt", "Krisna D. Cristian", "Informatics Engineering Student", "@belliond", "@beelliond", "virst132109@gmail.com", "Krisna Dwi Cristian", "081377753182", "github.com/Belliond", "krisna@github"]) {
  if (!textContent.includes(required)) fail(`Missing profile element: ${required}`);
}
if ((svg.match(/data:font\/woff2;base64,/g) || []).length !== 2) fail("Expected both embedded mono fonts.");

/* ── README wiring ── */
for (const [, file] of readme.matchAll(/assets\/([a-z-]+\.svg)/g)) if (!readFileSync(`assets/${file}`, "utf8")) fail(`README SVG is missing: ${file}`);
const { createHash } = await import("node:crypto");
const svgHash = createHash("sha256").update(svg).digest("hex").slice(0, 12);
if (!readme.includes(`assets/profile.svg?v=${svgHash}`)) fail("README cache-buster does not match the generated SVG.");

/* ── tag balance ── */
const tags = [...svg.matchAll(/<\/?[A-Za-z][^>]*>/g)].map((m) => m[0]);
const stack = [];
for (const tag of tags) {
  const close = tag.match(/^<\/([\w:-]+)/);
  if (close) { if (stack.pop() !== close[1]) fail(`Malformed SVG closing tag ${tag}`); }
  else if (!/^<[^>]+\/>$/.test(tag)) stack.push(tag.match(/^<([\w:-]+)/)[1]);
}
if (stack.length) fail(`Unclosed SVG tag: ${stack.at(-1)}`);

console.log(`✓ data ${contrib.total} contributions · ${contrib.active} active days · best streak ${contrib.best} · current ${contrib.cur}`);
console.log(`✓ repos ${repos.repos} · ${repos.stars}★ · ${repos.followers} followers · ${repos.tech.length} technologies`);
console.log(`  tech: ${repos.tech.join(", ")}`);
console.log(`✓ SVG 900x${height} · 4 panes, typewriter ${typeAnims.length} reveals, ${anims.length} animations, ${nodes} nodes, ${Math.round(bytes / 1024)} KB, one-shot ${loop}s, no filters · English-only text`);