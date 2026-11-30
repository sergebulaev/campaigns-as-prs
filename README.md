# Campaigns as pull requests

Run marketing the way you ship code. A campaign is a folder, each network is a Markdown file, the pull request is the approval, and the merge sends the posts to [Publora](https://publora.com?utm_source=github&utm_medium=campaigns-as-prs), which publishes them to LinkedIn, X, Threads, Bluesky, Mastodon, Telegram, Facebook, Instagram, TikTok and YouTube.

```
campaigns/2026-12-campaigns-as-prs/
  brief.md        what we announce, for whom, the one link
  linkedin.md     the post for LinkedIn
  x.md            the post for X (longer than 280 becomes a thread)
  threads.md      shorter, link at the end
  media/card.jpg
```

## What happens

| Step | What runs |
|---|---|
| Open a pull request | `Campaign check` validates every file (length per network, date in the future with a time zone, media exists, no TODO left) and posts a preview comment. Vale checks the text against `styles/Brand`. |
| Review | A person from `CODEOWNERS` approves. Edits after review are commits, so you see what the review did to the text. |
| Merge to `main` | `Campaign publish` sends each changed file to Publora: scheduled at `at:`, or a draft with `draft: true`. |
| Re-run | Each post has an idempotency key from its file and text, so a re-run never posts twice. |

Example: [the pull request that launched this repo](../../pulls?q=is%3Apr).

## Set it up in your repo

1. Copy `scripts/campaign.mjs`, `.github/workflows/`, `.vale.ini`, `styles/`, `AGENTS.md` and `campaigns/_template/`.
2. Connect your accounts in [Publora](https://publora.com?utm_source=github&utm_medium=campaigns-as-prs) and add an API key as the repository secret `PUBLORA_API_KEY`. Without the secret the publish step is a dry run: it prints what it would send.
3. Put your name in `.github/CODEOWNERS` and your words in `styles/Brand/Banned.yml`.
4. Start with `draft: true` in every file. The posts land in Publora as drafts and you look at them before anything goes live.

Media is sent as a raw GitHub URL of the merged commit, so this works as is in a public repo. In a private repo, host the files elsewhere and put their https URLs in `media:`.

Run the check locally:

```bash
node scripts/campaign.mjs check
node scripts/campaign.mjs publish --dry-run
```

No dependencies, Node 20+.

## Write campaigns with an agent

`AGENTS.md` holds the rules: where files go, the front matter, the voice. Claude Code, Codex, Cursor and Copilot read it. For network-specific writing there are open skills: [LinkedIn](https://github.com/sergebulaev/linkedin-skills), [X](https://github.com/sergebulaev/x-skills), [Threads](https://github.com/sergebulaev/threads-skills), [Instagram](https://github.com/sergebulaev/instagram-skills).

For release announcements without a campaign folder, use [publora-action](https://github.com/publora-team/publora-action): the release notes become the post.

## Why

Read the article: [Campaigns as pull requests](https://www.bulaev.net/p/campaigns-as-pull-requests?utm_source=github&utm_medium=campaigns-as-prs) in The Content Engineer.

MIT license.
