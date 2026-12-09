# Token Launch Radar

A radar for protocols that have not launched a token yet: it reads a sealed DefiLlama snapshot of the whole protocol universe, ranks every tokenless protocol by the value its token would plausibly carry if it launched, and gives each one a step-by-step farm plan.

[![Competition](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/HU123456-pro/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/HU123456-pro/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

For [make.fun — Build the best token launch radar](https://make.fun/bounty/token-radar-01).

## What it does

- Covers the snapshot's whole watchlist — every protocol with at least $50M TVL and no token on record, excluding wrapped, staked and bridged derivatives of protocols that already trade — and adds the 160 strongest pre-token protocols below that floor as an early radar. 200 rows in all, each with an implied value and a farm plan.
- Calibrates value from the market itself: each category's base multiple is the median market-cap/TVL of its traded protocols, winsorised and shrunk toward the global median by comp count, then adjusted for the category's launch propensity, the protocol's chain breadth, its 7-day TVL momentum and its age. The full decomposition of every row is on the board and in its detail view, and board.json alone reproduces every implied value exactly.
- Ships a static dashboard (no framework, no network): the ranked board with search, category and chain filters and five sort orders; a per-protocol detail view with the model decomposition, risk flags and the farm plan; a live-token view that sets traded protocols aside with their real market caps; and the model's calibration table.
- Every farm plan is generated from the protocol's own record — category, chains, TVL tier and age decide the action, the capital, the hold and a category-specific risk step. No protocol name is special-cased anywhere.

## Data

The only input is the competition's sealed snapshot: DefiLlama's protocol index (`https://api.llama.fi/protocols`, fetched 2026-11-14), provided by make.fun at `/input/snapshot.json`. The program reads nothing else and makes no network calls, so every run on the same snapshot produces the same board, byte for byte. There is no live data in this entry and nothing here is a price, a prediction or financial advice.

## Run it

Needs Node 22 or newer, standard library only — nothing to install.

```sh
# in the grader's sandbox the sealed input is mounted at /input and output goes to /output:
node main.ts

# anywhere else:
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Outputs: `board.json` (the ranked board), `data.js` (the dashboard's dataset), `dashboard/` (the static page), `screenshots/` (the three hand-in views) and `dossier.json` (the judge's summary, built with the vendored make.fun library). Open `out/dashboard/index.html` in a browser to read the board.

## Layout

- `main.ts` — the entry point: snapshot in, board, dashboard copy and dossier out.
- `lib/model.ts` — the model (radar-2): calibration, scoring, farm plans and the board gate.
- `dashboard/` — the static page: `index.html`, `app.css`, `app.js`.
- `screenshots/` — the board, a protocol detail view and a filtered view.
- `vendor/makefun-board.ts` — make.fun's dossier library, vendored unchanged.
- `board.json`, `dossier.json` — the generated board and dossier for this snapshot, committed so the result can be read without running anything.

## License

MIT — see `LICENSE`.
