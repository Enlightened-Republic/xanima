# What is live, and what is waiting

`main` is the version our own agents run. What isn't running yet stays in a draft
pull request until the day it is installed.

This page covers both repositories: this one (the engine and the brain service) and
[`xanima-openclaw`](https://github.com/Enlightened-Republic/xanima-openclaw) (the plugin).
They are installed together, never one without the other.

## Live since December 30, 2026

| Part | Code | Installed files | SHA-256 |
|---|---|---|---|
| Brain service | xanima `fb0b402` (#48) | `363734dc`, `finished/xanima-server-cli.js` | `85f8a539e9f27c174c6d985c75ddc3fd852cf4e965cf716580044d4b0886718c` |
| Plugin | xanima-openclaw `af2ad14` (#34), engine selfwake.34 | `919a9641`, `finished/plugin/dist/index.js` | `fb7a6d67e560d9fdb968e311a497a308685d9c734d98bff67d58f4c6a5a455ee` |
| Plugin settings list | same | `finished/plugin/openclaw.plugin.json` | `4308fb635465ad353cbdbb2b1bda8580ab2c84b9138a5bce2244636f6855f785` |

A fresh build of the same code gives the same files, except for the line with the build
time at the top of the service and of the plugin's `index.js`. So compare an installed
file with the hash above, or a new build with everything but that line.

## Waiting, not installed

| What | Pull requests | Waits for |
|---|---|---|
| Real sleep, and a phone that can be silent | #49 with xanima-openclaw #36, engine selfwake.36 | the world sending `senses.sleep`, then one restart |
| Residents make what is ordered out loud | xanima-openclaw #31 | its own go-ahead |

The releases on npm (`xanima` 0.8.0, `xanima-openclaw` 0.7.0) are older than `main`.

## With every install

1. Before: the code is in a pull request in each repository, and its checks passed.
2. Install both parts from the commits named there.
3. After it runs well: merge those pull requests, and update the tables above the same day.
4. If it is taken back out: put the older version back in the tables, and revert the merge.

Nothing on an installed machine updates itself from GitHub. To check one, take the
SHA-256 of its two files (`Get-FileHash` on Windows) and compare.
