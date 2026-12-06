// fetch-repos.mjs — ambil statistik repo publik dari GitHub API → repos.json.
// Dipakai pane "github" (jumlah repo, bintang, follower) dan pane "stack"
// (bahasa yang dipakai). Token opsional (Actions menyuntik GH_TOKEN) supaya
// tidak kena rate-limit.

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

const user = await get(`/users/${USER}`);
const repos = (await get(`/users/${USER}/repos?per_page=100&sort=pushed`)).filter((r) => !r.fork);

const byLang = {};
let stars = 0;
let forks = 0;
for (const r of repos) {
  stars += r.stargazers_count;
  forks += r.forks_count;
  const lang = r.language || "Other";
  byLang[lang] = (byLang[lang] || 0) + 1;
}

const data = {
  user: user.login,
  name: user.name || user.login,
  repos: repos.length,
  stars,
  forks,
  followers: user.followers,
  following: user.following,
  created: user.created_at.slice(0, 10),
  langs: Object.entries(byLang)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count })),
};

writeFileSync("repos.json", JSON.stringify(data, null, 2) + "\n");
console.log(`✓ repos.json · ${data.repos} repos · ${data.stars}★ · ${data.followers} followers · ${data.langs.length} bahasa`);