# Curling Shot Planner

Set up stones in the house, describe the outcome you want, and the app searches for the shot (speed, aim, spin) that produces it, then animates it. See [ROADMAP.md](ROADMAP.md) for the full plan.

Live: https://curling-shot-planner-app.netlify.app

## Layout

| Path             | What                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| `engine/`        | Pure TypeScript physics + optimizer (no DOM), tested with Vitest                                            |
| `app/`           | Vite + React + Tailwind UI, imports `@curling/engine`                                                       |
| `cli/`           | Node entry points (JSON-lines server) so analysis code can run the engine                                   |
| `app/src/state/` | UI state (Zustand), goal specs, presets, random positions, shareable links                                  |
| `analysis/`      | Python calibration, validation, sensitivity and data analysis; see [analysis/README.md](analysis/README.md) |

## Commands (run from the repo root)

```sh
npm install        # install all workspaces
npm run dev        # start the app at http://localhost:5173
npm test           # run engine tests
npm run ci         # format check, lint, typecheck, test, build (same as GitHub Actions)
npm run format     # auto-format everything with Prettier
```

Requires Node 22+.

## Deploy

Netlify builds from the repo root using [netlify.toml](netlify.toml) (`npm run build`, publishes `app/dist`). Every push to `main` deploys, and pull requests get deploy previews.
