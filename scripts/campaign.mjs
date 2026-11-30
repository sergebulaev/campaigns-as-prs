#!/usr/bin/env node
// campaign.mjs: check and publish marketing campaigns that live in campaigns/<slug>/.
//
//   node scripts/campaign.mjs check   [--changed BASE] [--out preview.md]
//   node scripts/campaign.mjs publish [--changed BASE] [--dry-run]
//
// One folder per campaign, one Markdown file per network (linkedin.md, x.md, threads.md ...).
// Each file has a small front matter block: when it goes out, which media, an optional first comment.
// `check` validates every file and writes a Markdown preview for the pull request.
// `publish` sends each file to Publora (https://publora.com) as a draft or a scheduled post.
// No dependencies: Node 20+ only.

import { readFileSync, readdirSync, existsSync, statSync, writeFileSync } from "node:fs";
import { join, basename, extname } from "node:path";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";

const ROOT = process.cwd();
const CAMPAIGNS = join(ROOT, "campaigns");
const API = process.env.PUBLORA_API_URL || "https://api.publora.com/api/v1";

// Network file name -> Publora connection prefix and the text limit we enforce.
const NETWORKS = {
  linkedin: { prefix: "linkedin", limit: 3000 },
  x: { prefix: "twitter", limit: 280, threadOk: true },
  threads: { prefix: "threads", limit: 500, threadOk: true },
  bluesky: { prefix: "bluesky", limit: 300 },
  mastodon: { prefix: "mastodon", limit: 500 },
  telegram: { prefix: "telegram", limit: 4096 },
  facebook: { prefix: "facebook", limit: 63206 },
  instagram: { prefix: "instagram", limit: 2200, needsMedia: true },
  tiktok: { prefix: "tiktok", limit: 2200, needsMedia: true },
  youtube: { prefix: "youtube", limit: 5000, needsMedia: true },
};
const IGNORED = new Set(["brief.md", "README.md"]);

// ---------- parsing ----------

function parseFrontMatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: text.trim() };
  const meta = {};
  let listKey = null;
  for (const raw of m[1].split("\n")) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    const item = raw.match(/^\s+-\s+(.*)$/);
    if (item && listKey) { meta[listKey].push(unquote(item[1])); continue; }
    const kv = raw.match(/^([a-z_]+):\s*(.*)$/);
    if (!kv) throw new Error(`cannot read front matter line: "${raw}"`);
    const [, k, v] = kv;
    if (v === "") { meta[k] = []; listKey = k; continue; }
    listKey = null;
    meta[k] = v === "true" ? true : v === "false" ? false : unquote(v);
  }
  return { meta, body: m[2].trim() };
}
const unquote = (s) => s.trim().replace(/^["'](.*)["']$/, "$1");

function readCampaign(slug) {
  const dir = join(CAMPAIGNS, slug);
  const posts = [];
  for (const f of readdirSync(dir).sort()) {
    if (extname(f) !== ".md" || IGNORED.has(f)) continue;
    const network = basename(f, ".md");
    const file = join("campaigns", slug, f);
    const { meta, body } = parseFrontMatter(readFileSync(join(dir, f), "utf8"));
    posts.push({ slug, network, file, meta, body });
  }
  const brief = existsSync(join(dir, "brief.md")) ? readFileSync(join(dir, "brief.md"), "utf8").trim() : "";
  return { slug, dir, brief, posts };
}

function listCampaigns(changedBase) {
  const all = readdirSync(CAMPAIGNS).filter((d) => !d.startsWith("_") && statSync(join(CAMPAIGNS, d)).isDirectory());
  if (!changedBase) return all;
  // A new branch or the first commit has no real base: compare with the empty tree.
  let base = changedBase;
  try { if (/^0+$/.test(base)) throw 0; execSync(`git rev-parse --verify --quiet ${base}^{commit}`, { stdio: "ignore" }); }
  catch { base = execSync("git hash-object -t tree /dev/null", { encoding: "utf8" }).trim(); }
  const out = execSync(`git diff --name-only ${base} HEAD -- campaigns`, { encoding: "utf8" });
  const touched = new Set(out.split("\n").filter(Boolean).map((p) => p.split("/")[1]));
  return all.filter((d) => touched.has(d));
}

// ---------- checks ----------

function checkPost(p, now = new Date()) {
  const errors = [], warnings = [];
  const net = NETWORKS[p.network];
  if (!net) { errors.push(`unknown network "${p.network}" (use one of: ${Object.keys(NETWORKS).join(", ")})`); return { errors, warnings }; }
  if (!p.body) errors.push("the post is empty");
  const len = [...p.body].length;
  if (len > net.limit) {
    if (net.threadOk) warnings.push(`${len} characters: longer than ${net.limit}, Publora will post it as a thread`);
    else errors.push(`${len} characters, the limit on ${p.network} is ${net.limit}`);
  }
  if (p.meta.at) {
    const t = new Date(p.meta.at);
    if (isNaN(t)) errors.push(`"at: ${p.meta.at}" is not a date. Use ISO 8601 with a time zone, e.g. 2026-12-02T15:00:00Z`);
    else if (!/(Z|[+-]\d\d:?\d\d)$/.test(p.meta.at)) errors.push(`"at: ${p.meta.at}" has no time zone`);
    else if (t < now) errors.push(`"at: ${p.meta.at}" is in the past`);
  }
  const media = p.meta.media || [];
  for (const m of media) if (!existsSync(join(CAMPAIGNS, p.slug, m))) errors.push(`media file not found: ${m}`);
  if (net.needsMedia && media.length === 0) errors.push(`${p.network} needs an image or a video`);
  if (/\[\[|TODO|TBD|lorem ipsum/i.test(p.body)) errors.push("the text still has a placeholder (TODO, TBD, [[...]])");
  return { errors, warnings };
}

function preview(campaigns) {
  let md = "<!-- campaign-preview -->\n## Campaign preview\n\n";
  let failed = 0;
  for (const c of campaigns) {
    md += `### \`${c.slug}\`\n\n`;
    if (c.brief) md += `> ${c.brief.split("\n").filter(Boolean)[0].replace(/^#\s*/, "")}\n\n`;
    md += "| Network | When | Length | Media | Status |\n|---|---|---|---|---|\n";
    for (const p of c.posts) {
      const { errors, warnings } = checkPost(p);
      failed += errors.length;
      const when = p.meta.draft ? "draft" : p.meta.at || "draft";
      const status = errors.length ? `❌ ${errors.join("; ")}` : warnings.length ? `⚠️ ${warnings.join("; ")}` : "✅";
      md += `| ${p.network} | ${when} | ${[...p.body].length} | ${(p.meta.media || []).length} | ${status} |\n`;
    }
    md += "\n";
    for (const p of c.posts) {
      md += `<details><summary>${p.network}</summary>\n\n${p.body.split("\n").map((l) => "> " + l).join("\n")}\n`;
      if (p.meta.first_comment) md += `\nFirst comment: ${p.meta.first_comment}\n`;
      md += "\n</details>\n\n";
    }
  }
  md += failed ? `**${failed} problem(s) to fix before merge.**\n` : "**Ready to merge.** On merge the posts go to Publora.\n";
  return { md, failed };
}

// ---------- publishing ----------

async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: { "x-publora-key": process.env.PUBLORA_API_KEY, "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status} ${body.code || ""} ${body.error || JSON.stringify(body)}`);
  return body;
}

function mediaUrl(slug, file) {
  // Media is served straight from the public repo at the merged commit.
  const repo = process.env.GITHUB_REPOSITORY, sha = process.env.GITHUB_SHA;
  if (!repo || !sha) return null;
  return `https://raw.githubusercontent.com/${repo}/${sha}/campaigns/${slug}/${file}`;
}

async function publish(campaigns, dryRun) {
  let connections = [];
  if (!dryRun) connections = (await api("/platform-connections")).connections || [];
  const results = [];
  for (const c of campaigns) {
    for (const p of c.posts) {
      const { errors } = checkPost(p);
      if (errors.length) throw new Error(`${p.file}: ${errors.join("; ")}`);
      const net = NETWORKS[p.network];
      const accounts = p.meta.account ? [p.meta.account]
        : connections.filter((x) => x.platformId.startsWith(net.prefix + "-")).map((x) => x.platformId);
      const body = { content: p.body, platforms: accounts };
      if (!p.meta.draft && p.meta.at) body.scheduledTime = new Date(p.meta.at).toISOString();
      const media = (p.meta.media || []).map((m) => mediaUrl(c.slug, m)).filter(Boolean);
      if (media.length) body.mediaUrls = media;
      if (p.meta.first_comment) body.firstComment = { text: p.meta.first_comment, platforms: [net.prefix] };
      // Same file, same text: same key. A re-run of the workflow never posts twice.
      const key = createHash("sha256").update(p.file + "\n" + JSON.stringify(body)).digest("hex").slice(0, 40);
      if (dryRun) { results.push({ file: p.file, mode: "dry-run", body }); continue; }
      if (!accounts.length) { results.push({ file: p.file, mode: "skipped", reason: `no ${p.network} account connected in Publora` }); continue; }
      const r = await api("/create-post", { method: "POST", body: JSON.stringify(body), headers: { "Idempotency-Key": key } });
      results.push({ file: p.file, mode: body.scheduledTime ? "scheduled" : "draft", postGroupId: r.postGroupId, scheduledTime: r.scheduledTime, warnings: r.warnings });
    }
  }
  return results;
}

// ---------- main ----------

const [cmd, ...args] = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const changed = opt("--changed");
const campaigns = listCampaigns(changed).map(readCampaign);

if (cmd === "check") {
  const { md, failed } = preview(campaigns);
  const out = opt("--out");
  if (out) writeFileSync(out, md);
  console.log(md);
  if (!campaigns.length) console.log("No campaigns changed.");
  process.exit(failed ? 1 : 0);
} else if (cmd === "publish") {
  const dryRun = args.includes("--dry-run") || !process.env.PUBLORA_API_KEY;
  if (dryRun && !args.includes("--dry-run")) console.log("PUBLORA_API_KEY is not set: dry run, nothing is sent.\n");
  const results = await publish(campaigns, dryRun);
  for (const r of results) console.log(JSON.stringify(r));
  if (!results.length) console.log("No campaigns changed.");
} else {
  console.log("usage: node scripts/campaign.mjs check|publish [--changed BASE] [--out file] [--dry-run]");
  process.exit(2);
}
