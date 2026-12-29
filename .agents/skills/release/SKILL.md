---
name: release
description: Release a new AqMoney version - refresh and check the landing page, README and design pictures from the demo, check the release notes, bump, tag, push, and confirm the version is live. Use when asked to release, ship, tag or publish a version, or to update the landing or README screenshots.
---

# Release AqMoney

One version for the app and the server. The commands and what the tag does are in
[`CONTRIBUTING.md`](../../../CONTRIBUTING.md#releases); this is the order to work in and what to
check. Releasing pushes to `main` and production: do it only when asked to.

## 1. Pictures, before the release

The landing page (`apps/web/public/landing/<en|ru>/<name>-<dark|light>.webp`), the README (it shows
the landing page's Overview) and `design/screens/*.png` all come from one script, on the demo's
synthetic data. Never replace one by hand or with a shot of a real account.

```bash
vp run @aqmoney/web#build
vp run screenshots          # about a minute; writes every picture
```

- Without Playwright's own browser, point `CHROME` at another Chromium. With a preview already
  running, pass its address as `BASE_URL`.
- An error such as "864px wide, not 960px" means the page's layout changed: fix the crop in
  `scripts/capture-screenshots.ts` on purpose, not its check.
- **Look at the pictures**, all names in `en` dark, then one light and one `ru` of each. The script
  finds cards by their order on the page, so after a layout change it can crop the wrong one and
  still succeed. Check that each shows what its name says, that nothing is cut in half, and that no
  demo banner or loading shape is in it.
- **Read the words around them.** The landing page's text (`landing_*` messages, in all three
  languages) and the README's Features must name what the pictures now show, and nothing that is
  gone. Open `/` in both themes and on a phone width, scrolling to each picture: they load lazily.
- Changed layouts, crops or words go to `main` in a PR before the release. When only the demo's
  figures moved, leave the pictures alone: the tag takes them again.

## 2. Release notes

- `git log v<last>..origin/main --oneline` against `.changeset/`: a change a person would notice
  with no changeset gets one. The changelog is the GitHub release's text, so read it as a user.
- Say what stopped working (addresses, features) as plainly as what is new.

## 3. Bump, tag, push

Only from an up-to-date `main` whose last CI run passed, with the commands in `CONTRIBUTING.md`.
Look at the diff before the commit: two `package.json`, two `CHANGELOG.md`, the used changesets, and
nothing else.

## 4. Confirm

- The CI, Build server and Release runs of the tag pass. The Release run also commits new pictures to
  `main` and deploys them: pull before the next commit.
- `gh release view v<version>` has both changelogs, and
  `ghcr.io/qaralabs/aqmoney-server:<version>` exists.
- The live app shows the version in Settings, and the demo opens on every page with no console
  errors. In the first minute of a rollout a page can ask for files of the other build and get 404;
  wait and look again before calling it broken.
- For a video of what changed, use the `release-video` skill.
