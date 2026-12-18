# Notes for coding agents

This file is for AI coding agents, and the people who run them, working on a contribution
to the Nuki Ring Card. [README.md](README.md) explains the card to its users,
[nuki-ring-card-spec.md](nuki-ring-card-spec.md) defines its behaviour, and
[PLAN.md](PLAN.md) records the setup and the decisions taken, with dates.

## What this is

A custom dashboard card for Home Assistant (`custom:nuki-ring-card`) that shows a Nuki
Smart Lock or Opener as a ring. It is written in TypeScript with Lit and built by Vite into
one file, `dist/nuki-ring-card.js`. That file is not in the repository; the release
workflow builds it and attaches it to the GitHub release.

The card works with two integrations, and a change has to keep both working:

- the built-in `nuki` integration, which reports only locked and unlocked;
- the custom integration `nuki_ng`, which adds the detailed Nuki state, the door sensor and
  the Opener's continuous mode.

## Where everything runs

Every npm script runs inside the dev container. `scripts/guard.mjs` stops a script that is
started on the host. `GUIDE_ALLOW_HOST=1` overrides this; it is meant for CI, which has no
container, so do not set it to get around the guard.

```sh
docker compose -f .devcontainer/docker-compose.yml up -d
# inside the "dev" container, in /workspace:
npm install
npm run check        # types, lint, tests with coverage, build
npm run ha:onboard   # once: prepares the test Home Assistant
```

The compose file starts three containers:

| Container       | What it is                                                                   |
| --------------- | ---------------------------------------------------------------------------- |
| `dev`           | Node 22, the project at `/workspace`. All npm scripts run here.              |
| `homeassistant` | A test Home Assistant at `http://127.0.0.1:8123` that loads the built card.  |
| `bridge`        | Simulated Nuki Bridges (`dev/bridge/bridge.mjs`), so no real lock is needed. |

`npm run ha:onboard` creates the test user (`dev` / `dev-dev-dev`), downloads `nuki_ng` at
a pinned commit and sets up both integrations against the simulated bridges. The dashboard
"Nuki card" (`/nuki-dev`) then shows four devices: `lock.wohnung` and `lock.haustur`
through `nuki_ng`, `lock.garten` and `lock.hof` through the built-in integration. Its
buttons change the simulated devices (door open, motor blocked and so on).

Other scripts:

| Script           | What it does                                                       |
| ---------------- | ------------------------------------------------------------------ |
| `npm run dev`    | Rebuilds `dist/nuki-ring-card.js` when a file in `src` changes.    |
| `npm run demo`   | Serves a preview page with every state at `http://127.0.0.1:5173`. |
| `npm test`       | Runs the unit tests once; `npm run test:watch` keeps them running. |
| `npm run format` | Formats the code with Prettier.                                    |

After a rebuild, reload the Home Assistant page without the cache to get the new card.

## Layout

| Path                     | Content                                                                    |
| ------------------------ | -------------------------------------------------------------------------- |
| `src/nuki-ring-card.ts`  | The card element: configuration, rendering, running the actions.           |
| `src/editor.ts`          | The form of the visual editor, built for the chosen device. Pure.          |
| `src/editor-element.ts`  | The editor element: shows that form with Home Assistant's `ha-form`.       |
| `src/form-style.ts`      | Adds a style to fields inside `ha-form`, through its shadow roots.         |
| `src/discovery.ts`       | Finds the entities that belong to a lock, for either integration.          |
| `src/resolve.ts`         | From entity states to what the ring shows. Pure; follows the spec's table. |
| `src/model.ts`           | Glue between Home Assistant's state and `resolve.ts`.                      |
| `src/actions.ts`         | Which service a tap, double tap or hold calls.                             |
| `src/gestures.ts`        | Tap, double tap and hold from pointer and keyboard events.                 |
| `src/pending.ts`         | The flashing ring while the card's own action is under way.                |
| `src/continuous.ts`      | Remembers continuous mode for the built-in integration's Opener.           |
| `src/debug.ts`           | The text of the diagnostics view.                                          |
| `src/localize.ts`        | The card's own texts; `src/translations` holds one JSON file per language. |
| `src/styles.ts`          | Styles and the CSS variables for the colours.                              |
| `src/types.ts`           | The parts of Home Assistant's frontend API the card uses.                  |
| `test/`                  | Unit tests (Vitest with happy-dom); `fixtures.ts` builds the test states.  |
| `demo/`                  | The local preview page of `npm run demo`.                                  |
| `site/`                  | The public demo page, deployed to GitHub Pages.                            |
| `dev/`                   | The test Home Assistant's configuration and the simulated bridges.         |
| `docs/images/`           | The screenshots in the README.                                             |

## Rules for a change

- `npm run check` has to pass. CI runs the same command on every push and pull request.
- Coverage stays at 95 % or above for statements, branches, functions and lines. New
  behaviour comes with tests; a bug fix comes with a test that fails without the fix.
- Logic goes into the pure modules (`resolve.ts`, `actions.ts`, `pending.ts`,
  `continuous.ts`, `discovery.ts`), where it can be tested without a browser. The card
  element stays thin.
- ESLint runs with the strict type-checked rules. Fix the cause instead of disabling a rule.
- The only runtime dependency is Lit. Do not add another one without discussing it in an
  issue first; the card is a single file that users download.
- The card has no dependency on Home Assistant's frontend types. What it needs is typed in
  `src/types.ts`.
- The oldest supported Home Assistant is 2024.11 (`hacs.json`). A newer frontend feature
  needs a fallback for that version.
- Unit tests do not show that the card works in Home Assistant. Try a change to rendering,
  gestures, discovery or actions on the "Nuki card" dashboard, with a device of each
  integration, and say in the pull request what you tried.

## Texts and translations

- No user-visible text in the code. Texts are keys in `src/translations/en.json`, which is
  the reference; every other language file has the same keys and placeholders.
  `npm run lint` fails otherwise.
- A new language is one new file named after its language tag (`fr.json`, `pt-br.json`).
- For the lock's own states ("Locked", "Unlocking", "Unavailable") the card shows Home
  Assistant's wording through `hass.formatEntityState`. Do not add translations for them.
- A new or changed option is described in the README's option tables and, if users will
  notice the change, in `CHANGELOG.md`.

## Test data and privacy

- Fixtures, the simulated bridges and the demo use invented Nuki IDs (400000000 to
  400000010) and invented device names. Never put a real Nuki ID, bridge token, address or
  entity list from somebody's home into the repository, an issue or a pull request.
- The test Home Assistant listens on 127.0.0.1 only and has a known password. Do not change
  the compose file to expose it.
- `nuki_ng` is downloaded by `npm run ha:onboard` and is not part of this repository. Do not
  copy its code here.

## Markdown

Prettier does not touch `*.md`. Wrap prose by hand at about 92 characters and keep tables
aligned.

## Commits, releases and security

- Commit and push only when the person you work for asks. A commit message says in one
  imperative sentence what the change does; details follow in the body.
- A release is the maintainer's job: the version in `package.json`, an entry in
  `CHANGELOG.md` and a GitHub release whose tag is `v` plus that version. The release
  workflow refuses a tag that does not match, then builds and attaches the card.
- Do not edit `nuki-ring-card-spec.md` as part of another change. If the code and the spec
  disagree, raise it in the issue or pull request.
- A security problem is reported privately, as [SECURITY.md](SECURITY.md) describes, not in
  a public issue.
