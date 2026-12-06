// fetch-repos.mjs — ambil statistik repo + teknologi yang benar-benar dipakai
// dari GitHub API → repos.json.
//
// Bukan cuma field `language` (itu hanya bahasa utama per repo): untuk tiap repo
// kita baca /languages (semua bahasa + byte) lalu telusuri file tree untuk
// menandai Supabase, PostgreSQL, dan GitHub Actions. Token (GH_TOKEN di Actions)
// dipakai supaya tidak kena rate limit.

import { writeFileSync } from "node:fs";

const USER = "Belliond";
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "";
const headers = {
  "User-Agent": "profile-card",
  Accept: "application/vnd.github+json",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};

async function get(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
  return res.json();
}

async function raw(repo, branch, path) {
  const res = await fetch(`https://raw.githubusercontent.com/${USER}/${repo}/${branch}/${path}`, {
    signal: AbortSignal.timeout(30_000),
  });
  return res.ok ? res.text() : "";
}

// TensorFlow/Keras tidak muncul di /languages, jadi cek notebook + manifest.
const MANIFESTS = new Set(["requirements.txt", "pyproject.toml", "environment.yml", "pipfile"]);
async function usesTensorFlow(repo, branch, tree) {
  const blobs = (tree.tree || []).filter(
    (t) =>
      t.type === "blob" &&
      t.size < 2_000_000 &&
      (t.path.toLowerCase().endsWith(".ipynb") || MANIFESTS.has(t.path.split("/").pop().toLowerCase())),
  );
  const pick = [...blobs.filter((t) => t.path.endsWith(".ipynb")), ...blobs.filter((t) => !t.path.endsWith(".ipynb"))].slice(0, 3);
  for (const file of pick) {
    try {
      if (/tensorflow|keras/i.test(await raw(repo, branch, file.path))) return true;
    } catch {}
  }
  return false;
}

// Nama bahasa GitHub → label yang tampil di kartu.
const LABEL = {
  "Jupyter Notebook": "Jupyter",
  TeX: "LaTeX",
  SQL: "PostgreSQL",
  PLpgSQL: "PostgreSQL",
};
// Skrip shell kecil bukan "stack"; jangan penuhi pane dengan noise.
const IGNORE = new Set(["Shell", "PowerShell", "Batchfile", "Makefile", "Procfile", "Roff"]);

const user = await get(`/users/${USER}`);
const list = (await get(`/users/${USER}/repos?per_page=100&sort=pushed`)).filter((r) => !r.fork);

const bytes = new Map();
const repoCount = new Map();
let stars = 0;
let forks = 0;

for (const repo of list) {
  stars += repo.stargazers_count;
  forks += repo.forks_count;
  const seen = new Set();
  try {
    const langs = await get(`/repos/${USER}/${repo.name}/languages`);
    for (const [lang, count] of Object.entries(langs)) {
      if (IGNORE.has(lang)) continue;
      const name = LABEL[lang] || lang;
      bytes.set(name, (bytes.get(name) || 0) + count);
      seen.add(name);
    }
    const branch = repo.default_branch || "main";
    const tree = await get(`/repos/${USER}/${repo.name}/git/trees/${branch}?recursive=1`);
    const paths = (tree.tree || []).filter((t) => t.type === "blob").map((t) => t.path.toLowerCase());
    if (paths.some((p) => p.startsWith("supabase/"))) seen.add("Supabase");
    if (paths.some((p) => p.endsWith(".sql"))) seen.add("PostgreSQL");
    if (paths.some((p) => /^\.github\/workflows\/.+\.ya?ml$/.test(p))) seen.add("GitHub Actions");
    if (paths.some((p) => p.endsWith("androidmanifest.xml"))) seen.add("Android");
    if (await usesTensorFlow(repo.name, branch, tree)) seen.add("TensorFlow");
  } catch (err) {
    console.warn(`skip ${repo.name}: ${err.message}`);
  }
  for (const name of seen) repoCount.set(name, (repoCount.get(name) || 0) + 1);
}

// Urutkan: dipakai di repo terbanyak dulu, lalu total byte.
const tech = [...repoCount.keys()].sort(
  (a, b) => repoCount.get(b) - repoCount.get(a) || (bytes.get(b) || 0) - (bytes.get(a) || 0),
);

const data = {
  user: user.login,
  name: user.name || user.login,
  repos: list.length,
  stars,
  forks,
  followers: user.followers,
  following: user.following,
  created: user.created_at.slice(0, 10),
  tech,
};

writeFileSync("repos.json", JSON.stringify(data, null, 2) + "\n");
console.log(`✓ repos.json · ${data.repos} repos · ${data.stars}★ · ${data.followers} followers`);
console.log(`  tech (${tech.length}): ${tech.join(", ")}`);