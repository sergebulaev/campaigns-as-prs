# Rules for agents writing campaigns in this repo

Claude Code, Codex, Cursor and Copilot read this file. People follow it too.

## Where things go
- One campaign = one folder in `campaigns/<yyyy-mm-slug>/`. Copy `campaigns/_template/`.
- `brief.md`: what we announce, for whom, the one link. The first line becomes the title of the preview.
- One file per network: `linkedin.md`, `x.md`, `threads.md`, `bluesky.md`, `mastodon.md`, `telegram.md`, `facebook.md`, `instagram.md`, `tiktok.md`, `youtube.md`.
- Images and video in `media/` of the campaign. Instagram, TikTok and YouTube need one.

## Front matter
```
---
at: 2027-01-15T15:00:00Z      # when it goes out, ISO 8601 with a time zone
draft: true                    # or: merge puts it into Publora as a draft, a person publishes
media:
  - media/card.jpg
first_comment: "a link or a question under the post"
account: linkedin-AbC123       # optional: one Publora connection instead of every account of this network
---
```

## Voice
- Short sentences, plain words. Say what happened, with numbers and dates.
- No em dashes. No "not X, but Y". No hype words: the list is in `styles/Brand/Banned.yml`, Vale fails the pull request on them.
- Write each network on its own. LinkedIn: the story. X: the point in one or two sentences. Threads: shorter, the link at the end.
- No invented quotes, numbers or customer stories.

## How a campaign ships
1. Open a branch and a pull request with the campaign folder.
2. The check posts a preview on the pull request: every network, its date, length and problems.
3. A person from `CODEOWNERS` reviews it. Changes after review are commits.
4. Merge to `main`. The publish workflow sends each file to Publora: scheduled if it has `at:`, a draft if `draft: true`.
