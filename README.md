# JAMS web app

Next.js front end, installable PWA and browser extension for JAMS. The API lives in
[backend_v0](https://github.com/JOB-APPLICATION-MANAGMENT-SYSTEMS-JAMS/backend_v0).

```bash
pnpm install
pnpm dev        # http://localhost:3000, expects the API on http://localhost:8000
```

| Variable | Where | Meaning |
| --- | --- | --- |
| `API_BASE_URL` | server | Address of the API. Production falls back to the deployed backend. |

The browser only talks to this app. `/api/proxy/*` forwards to the API and adds the
session from an http-only cookie, so page scripts never see a token.

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm build
pnpm test       # real Chromium; needs the build above
```

`pnpm exec playwright-core install chromium` fetches the browser the tests use, or set
`JAMS_BROWSER` to an existing one. By default they run against stand-in APIs; set
`JAMS_API`, `JAMS_EMAIL` and `JAMS_PASSWORD` to use a running one.

## Reading without a connection

`public/sw.js` keeps the pages and answers a signed-in person has seen, plus the main
screens, on their device. It always asks the network first and falls back to the kept
copy when there is no answer within four seconds. Signing in or out clears everything
that was kept. Changes are never queued: a save that cannot reach the API says so.

## Extension

`extension/` is a Manifest V3 extension with no build step. Open `chrome://extensions`,
turn on Developer mode, choose **Load unpacked** and select the folder. On an
application form, press the JAMS button or Alt+Shift+J:

1. it reads every field, including selects, radios, custom dropdowns and file inputs;
2. `POST /autofill/plan` answers them from the profile, saved answers and careful guesses;
3. it fills the form, attaches the résumé and cover letter, and lists what to check;
4. confirmed answers are saved for the next form.

It never presses the submit button.
