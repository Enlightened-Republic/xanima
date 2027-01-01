# What is live, and what is waiting

`main` is the version our own agents run. What isn't running yet stays in a draft
pull request until the day it is installed.

This page covers both repositories: this one (the engine and the brain service) and
[`xanima-openclaw`](https://github.com/Enlightened-Republic/xanima-openclaw) (the plugin).
The brain service and the plugin are installed together, never one without the other.

## Live since January 1, 2027

| Part | Code | Installed files | SHA-256 |
|---|---|---|---|
| Brain service | xanima `f63b604` (#49) | `0b17a13`, `finished/xanima-server-cli.js` | `5ae12b7b5240e6a5850ef90c41daaf1467bf0d1d8eaec258e09c023f97bd31a1` |
| Plugin | xanima-openclaw `969c427` (#36, with #37 in it), engine selfwake.36 | `f2b2fab`, `finished/plugin/dist/index.js` | `6646a093d9274036b8a49a87a504a5ea63a4279a4a70b7f992b35fdde2f7dcf2` |
| Plugin settings list | same | `finished/plugin/openclaw.plugin.json` | `7a49043820f8052c043af006612363b6a9a3b728db766d5a08ce424ec7311139` |
| Residents program | xanima-openclaw `36dd301` (#31), engine selfwake.36 | `dist/residents.js`, built from it | `a474e6ee13e2ad88dcd09008f7581ed1089f85f95a005c4d9117482510c26b4b` |
| Its starter on Windows | same | `windows/run.mjs` | `02c1ef929027ac2db895420edd1bf1e4f49b0775b4f7533ad7ae2d9896b636e3` |

The residents program runs by itself and is installed on its own, without the other two.
#31 also touched two files of the plugin (`src/world.ts`, `src/self-wake.ts`). The installed
plugin is still `969c427`, so a new build of `main` gives another `index.js`. What is
different there is used only by residents.

New in it: real sleep, and a phone that can be silent. Both need a world that sends
`senses.sleep` and `senses.phone`.

Before it, since December 30, 2026: xanima `fb0b402` (files `363734dc`) with
xanima-openclaw `af2ad14` (files `919a9641`). To go back to it, first take `quietJobs`
and `calmSeconds` out of the settings, because it refuses them.

A fresh build of the same code gives the same files, except for the line with the build
time at the top of the service and of the plugin's `index.js`. So compare an installed
file with the hash above, or a new build with everything but that line.

## Waiting, not installed

| What | Pull requests | Waits for |
|---|---|---|
| A phone that runs low or is dead is noticed | xanima #52 | its own go-ahead |
| Photos on their phone: told once, and really seen | xanima-openclaw #38 | its own go-ahead |

The releases on npm (`xanima` 0.8.0, `xanima-openclaw` 0.7.0) are older than `main`.

## With every install

1. Before: the code is in a pull request in each repository, and its checks passed.
2. Install both parts from the commits named there.
3. After it runs well: merge those pull requests, and update the tables above the same day.
4. If it is taken back out: put the older version back in the tables, and revert the merge.

Nothing on an installed machine updates itself from GitHub. To check one, take the
SHA-256 of its two files (`Get-FileHash` on Windows) and compare.
