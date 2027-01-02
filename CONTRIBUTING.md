# Contributing

How changes reach `main`, for people and agents alike. Coding rules live in
[AGENTS.md](AGENTS.md). Visual rules live in [DESIGN.md](DESIGN.md).

## Development

The repository is a [Vite+](https://viteplus.dev) monorepo. Install the `vp` CLI, then:

```bash
git submodule update --init --depth 1   # ZenMoney's artwork (contrib/banks, contrib/zerro)
vp install        # install dependencies
vp run dev        # start the web app on http://localhost:3000
vp check          # format, lint and type-check
vp run ready      # check, test and build everything
```

- `apps/web` is the TanStack Start application, one Cloudflare Worker. The build prerenders a
  single HTML shell into `apps/web/dist/client`, which Cloudflare serves for every page; the
  worker (`apps/web/dist/server`) only renders the landing page (`/`) and answers `/api/receipt`. `vp run dev` and
  `vp -C apps/web preview` run it in the Workers runtime locally.
- `design/` holds the pen.dev design source, its exported previews, and the English dark demo
  screenshots it uses in `design/screens/`.
- Try your change on the demo (**Try the demo** on the landing page). Its data is synthetic and
  lives in `packages/core/src/shared/api/zenmoney/fixture.ts`.

## Releases

One version for the app and the server: `@aqmoney/web` and `@aqmoney/server` are released together
with [Changesets](https://github.com/changesets/changesets) and always carry the same version.

- A change a user would notice comes with a changeset: run `vp exec changeset`, pick the package it
  changes (the app, the server, or both), `patch`, `minor` or `major`, and write one line for
  users. Commit it with the change.
- Before a release, check the landing page and README pictures, as
  [the release skill](.agents/skills/release/SKILL.md) says.
- To release, on an up-to-date `main`:

  ```bash
  vp exec changeset version   # bump both packages, write their CHANGELOG.md
  vp check --fix
  version=$(jq -r .version apps/web/package.json)
  git commit -am "chore: release $version"
  git tag -m "v$version" "v$version"
  git push --atomic origin main "v$version"
  ```

  The tag publishes the server image as `ghcr.io/qaralabs/aqmoney-server:x.y.z` and `latest`,
  refreshes the landing and `design/screens/` screenshots from the demo onto `main` (redeploying
  the web assets when they change), and creates a GitHub release with that version's changelogs and
  the program for AI assistants, `aqmoney-mcp.mjs` (`.github/workflows/release.yml`). To regenerate them locally after building `@aqmoney/web`, run
  `vp run screenshots`.

- `main` deploys the app and the API's Worker, and publishes the server image as `main`, on every push, release or not. An
  app build names itself after the last release and the commits on top of it, `1.0.0+3.ab12cd3`;
  Settings and the Cloudflare deployment show it.

## One problem per PR

- Each PR solves one underlying problem. Count problems, not files. One fix may touch a package,
  the app, tests, and docs.
- A cleanup, refactor, dependency bump, or second fix goes in its own PR unless the first change
  cannot work without it.
- A large diff that solves one problem is fine. A small diff that does two things is not.
- Read your diff against `main` before opening the PR. Remove what the problem does not need:
  drive-by formatting, renames, debug leftovers.
- Do not widen scope while working. Report unrelated problems you find instead of fixing them in
  passing.

## Stack dependent changes

When work has several parts that depend on each other, open a stack instead of one combined PR.
Each layer is one PR and one problem, and reviewers see only that layer's diff.

- Plan the layers before writing code. Splitting a finished branch afterwards tends to leave
  layers that only work together.
- Put foundations at the bottom: a data-model change below its consumers, a refactor below the
  feature that needs it.
- Every layer builds and passes its checks on its own, so `main` stays green after each merge.
- Fix a problem in the layer that owns it, then sync the layers above. Do not patch a lower
  layer's concern from the top.
- Independent changes are not a stack. Open them as separate PRs against `main` so one can merge
  without waiting for the other.
- Merge from the bottom up.

Use [bstack](https://github.com/wsehl/bstack), where each commit on one local branch becomes
one PR, or [`gh stack`](https://github.com/github/gh-stack), where each layer is its own branch.
Both produce a native GitHub stack. Pick one per stack and let it own the branches and bases. Do
not edit those by hand or mix the two tools on one stack. bstack also takes each PR's title from
its commit subject. The description is yours, written with `gh` as below.

## Titles

PRs are squash-merged, so the PR title becomes the commit on `main`. Use Conventional Commits.

- Use `type(scope): summary` with the area as scope, such as `web`, `sync`, `savings`, `design`,
  or `repo`.
- Say what changes for the person using the app, not which functions moved.
  - Good: `fix(savings): count a cross-currency transfer once in the period total`
  - Bad: `fix(savings): update sumTransfers to check instrument`
- Use `feat` and `fix` only for changes to what the app does. Everything else is `refactor`,
  `test`, `docs`, `build`, `ci`, or `chore`.

## Descriptions

Follow the [PR template](.github/pull_request_template.md): Problem, Change, Verification.

- A PR description is not a commit message. Write it to a file and set it with
  `gh pr create --body-file <file>`, or `gh pr edit <number> --body-file <file>` to change it.
- Do not hard-wrap it. GitHub keeps every line break, so a description wrapped at 72 columns
  reads as a narrow column. One paragraph or list item is one line.
- A commit message stays a commit message: the title, then a few plain sentences on what changed
  and why, wrapped at 72. No template headings, no screenshots, no tables.
- Problem: the problem in a sentence or two.
- Change: how this solves it. If it spans areas, say why each part belongs to the same fix. Do not
  list files or summarize the diff.
- Verification: say how you checked the change and what you saw. "Tests pass" is not evidence.
  State what you could not check.
- Use short, plain sentences. One fact per sentence.
- Write what a reviewer needs to judge the change. A complex change can take more room. Do not pad
  a simple one.
- UI changes need before and after screenshots, in light and dark when both are affected. No
  videos.
- Every PR from this repository is uploaded to Cloudflare as a preview, `<branch>-aqmoney.<subdomain>.workers.dev`,
  and the PR shows it as its deployment and in a comment. A draft PR gets one too. Take screenshots there or from a local build.
- Take screenshots from the demo account. Never show a real account's data.
- Screenshots live on the `pr-assets` branch, never on a code branch. GitHub has no API for
  attaching an image to a PR, so push the files there and link them:

  ```bash
  git fetch origin pr-assets
  git worktree add ../pr-assets pr-assets
  mkdir -p ../pr-assets/<pr-number> && cp *.png ../pr-assets/<pr-number>/
  git -C ../pr-assets add . && git -C ../pr-assets commit -m "#<pr-number>"
  git -C ../pr-assets pull --rebase && git -C ../pr-assets push && git worktree remove ../pr-assets
  ```

  In the description: `![Before, light](https://github.com/QaraLabs/aqmoney/blob/pr-assets/<pr-number>/before-light.png?raw=true)`.
  An image dragged into the PR in a browser works too.

- Never write to a real ZenMoney account to verify a change unless the task explicitly calls for
  it.

## Design

A change to how the product looks or behaves starts in `design/` and `DESIGN.md`. Update them in
the same PR as the code, or in the layer directly below it in a stack.
