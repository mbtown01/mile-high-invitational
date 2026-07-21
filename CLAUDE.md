# CLAUDE.md — Mile High Invitational scoring app

Read this before touching anything. `SPEC.md` is the authoritative rules document; this file is
about how to work on the code.

## What this is

A single-file web app for scoring a 4-player, 6-round golf trip in the Denver area (July 2026).
The owner runs it on an iPhone as the sole scorekeeper. It must work with no signal, on a course,
in bright sun, one-handed.

**The whole app is `mile_high_invitational.html`.** One file. No build step, no npm install, no
framework. That is a hard requirement, not a starting point — see "Constraints" below before
proposing otherwise. The one deliberate exception is the optional editor/viewer sync feature (see
below): it adds a small Netlify Function as deploy-only tooling, but the app itself is still one
dependency-free HTML file, and the owner's own editing workflow remains fully offline-capable —
sync is a best-effort addition layered on top, never a requirement.

## Repository layout

```
mile_high_invitational.html   the entire application (~57 KB)
SPEC.md                       tournament rules + verified course data
CLAUDE.md                     this file
test/engine.test.js           node test harness — run this after every change
tools/verify_courses.py       re-audits the source spreadsheet (needs openpyxl)
netlify.toml                  deploy config: copies the HTML to dist/index.html, wires up
                               netlify/functions/
netlify/functions/sync.js     tiny read/write endpoint for editor→viewer score sync (Netlify
                               Blobs-backed) — deploy-only, not part of the app file itself
package.json, package-lock.json   deploy-only — declares @netlify/blobs so Netlify's build
                               installs it. Required: a package.json colocated in
                               netlify/functions/ alone is NOT enough — the function fails at
                               runtime with "Cannot find module '@netlify/blobs'" without a
                               root-level one too. Confirmed by hitting the live /api/sync
                               endpoint and seeing that exact error. Don't remove this.
assets/                        source images (logo, player photos) — not read by the app at
                               runtime, everything needed from them is already embedded as
                               base64 in the HTML. Kept only so they can be re-cropped/swapped
                               later; safe to ignore.
mile_high_invitational.xlsx   original source spreadsheet — see "Verification status" below
```

## How to test

There is no test framework. `test/engine.test.js` extracts the `<script>` block from the HTML,
stubs the handful of browser globals it needs, and runs assertions against the real scoring
functions.

```bash
node test/engine.test.js      # exits non-zero on failure
```

Run it after every change. It covers course handicap math against known-good values, per-hole
stroke allocation, the net double bogey cap, Stableford conversion, all six round formats, tie
splitting, tee switching, the backup codec round-trip, and a full render pass over every
tab × round × tee combination. If you add scoring behaviour, add a case.

The render pass is the cheap smoke test that catches syntax errors and undefined references,
since there's no compiler.

## Architecture

Everything lives in one `<script>` block, in this order:

1. **`ROUNDS`** — static data. Six rounds, each with three tee options carrying their own
   rating, slope, yardage, par array, and stroke-index array. `dflt` marks the default tee.
   **`SCHEDULE`** sits right after it — same status (static, hardcoded, transcribed from the
   spreadsheet's Schedule tab), covering the whole trip's arrival/tee-times/hotels/departure.
2. **State** — a single global `S`. Players, lock flag, selected tees, scores, UI position.
3. **Storage** — three layers, see below. Right after it: **editor/viewer sync** — `EDIT_TOKEN`/
   `EDITOR` (identity, from a `?edit=` URL token), `pushState()`/`pullState()`/`applySynced()`
   (best-effort push-on-save for the editor, poll-on-load for viewers, hitting the
   `netlify/functions/sync.js` endpoint). See the "Constraints" offline carve-out above.
4. **Engine** — `R()`, `ch()`, `pipsOf()`, `net()`, `stbl()`, `computeRound()`, `standings()`,
   plus `tripAutoIdx()`/`tripIdxNow()`/`fmtCountdown()` for the Trip tab. All pure functions of
   `S` (and, for the trip helpers, the wall clock).
5. **Render** — `viewTrip()`, `viewPlay()`, `viewCard()`, `viewStand()`, `viewSetup()` return
   HTML strings. Full re-render on every interaction. No virtual DOM, no diffing, no event
   listeners — inline `onclick` handlers calling global functions. `viewTabs()`/`render()` hide
   the Setup tab and redirect away from it whenever `!EDITOR`.
6. **Actions** — mutate `S`, call `render()`. The data-mutating ones (`setTee`, `bump`, `setPar`,
   `setName`, `setIdx`, `toggleLock`, `wipe`, `restore`) start with `if(!EDITOR)return;` — cheap
   defense in depth, though the real security boundary is the server-side token check in
   `netlify/functions/sync.js`, since a client-side flag can always be bypassed via devtools.

### The `R(n)` indirection matters

Never read `ROUNDS[n-1]` directly for anything score-related. Call **`R(n)`**, which resolves the
round against the *currently selected tee* and returns a flattened object with the right
`rating`, `slope`, `par`, `pars`, `idx`. Reading `ROUNDS` directly will silently use the wrong
tee's data.

`R()` and `pipsCached()` are memoised in `_rc` / `_pc`. **Both caches must be cleared whenever a
handicap index or tee selection changes.** `save()` clears them; `setTee()` clears them
explicitly. If you add another mutation path that touches indexes or tees, clear them there too.

### Storage — three independent layers

1. **`localStorage`** — primary. Probed at startup into `STORE.ok`; the UI shows red and warns
   if unavailable.
2. **URL hash** — `save()` rewrites the hash with the full encoded state via `history.replaceState`
   *only when `STORE.ok` is false* — i.e. reactively, the moment `localStorage` actually fails,
   using whatever state is current at that instant. Works on `file://` where `localStorage`
   throws. Deliberately does **not** fire on every save when storage is healthy (the normal case
   now that the app is hosted on a real `https://` origin) — mirroring on every interaction kept
   turning the visible URL into an unbookmarkable blob, breaking "Add to Home Screen." If you ever
   touch this, keep the `if(!STORE.ok)` gate — it's what keeps the address bar stable.
3. **Backup code** — `encode(S)` / `decode(str)`. ~485 chars, format `MHI2`. The entire
   tournament as one line of text the user can paste anywhere.

**Why three:** `localStorage` throws a SecurityError when the origin is `file:` scheme, which is
exactly how someone opens an HTML file from the iOS Files app. Don't remove the fallbacks.

**If you change the state shape, bump the codec.** `decode()` currently accepts `MHI1`
(pre-tee-selection) and `MHI2`. Keep older versions loading — the user may be restoring a code
they texted themselves days earlier.

## Constraints — check before proposing changes

- **No dependencies, no build, one file.** The app itself is still exactly one dependency-free
  HTML file — nothing about editing it locally requires npm, bundling, or a second file. The
  `netlify/functions/` directory is deploy-only backend tooling for the optional viewer-sync
  feature; it never runs on the user's device and the app has zero import/require of it.
- **Must work offline for the editor.** No CDN fonts, no external CSS. System font stack only
  (`-apple-system` for UI, `ui-monospace` for all numerals). The one sanctioned exception is
  `pushState()`/`pullState()` (search the script for "sync: single editor"), which are
  best-effort, fire-and-forget, and never block or gate any editing action — the editor's
  save/load/backup-code path is completely unaffected by being offline. Don't add any other
  network call without the same guarantee.
- **Sun readability governs colour.** Palette is "Fairway": warm ivory ground, spruce `#17693F`
  for team 1, plum `#7A2456` for team 2. Colour means *team identity only* — never decoration.
  Two rules that are easy to break accidentally:
  - The two team tints must differ in **luminance**, not just hue. An earlier version had them at
    a 1.01 ratio; in glare the teams became indistinguishable. Current gap is 1.60. If you touch
    `--t1bg` / `--t2bg`, re-check the ratio.
  - Avoid red/green as the team pair. ~1 in 12 men can't separate them.
- **`localStorage` is blocked in the claude.ai artifact preview.** It fails gracefully to memory
  there. This is expected — don't "fix" it. It works on a real device.
- **Never use `<form>` tags.** Inline handlers only.

## Decisions already made (don't relitigate without asking)

| Decision | Reasoning |
|---|---|
| Single scorekeeper, one device *for editing* | Deliberately revisited once the app was on Netlify: viewers can now watch scores live (see `EDITOR`/`pushState`/`pullState`), but writes are still single-writer, gated by a server-checked secret token (`?edit=` query param), not a shared-write model. The original worry — a backend, accounts, and breaking with no signal — is why the editor's path stays fully local-first; sync is additive, not a replacement. |
| Gross score entry, net computed | User wants to look back at gross later. Never ask the user for net. |
| Full handicap allocation, not relative to low man | Matches the source spreadsheet exactly, verified across 432 holes. |
| Round pairings rotate front/back in rounds 2 and 4 | Confirmed by the user against ambiguous spreadsheet wording. See SPEC. |
| Max net double bogey applies in **every** round | User override; the spreadsheet only stated it for rounds 4–6. |
| Default tee = "closest to 6200" for all six rounds | Includes Bear Dance White, changed from the spreadsheet's White/Blue. |
| Tees lock once any score exists in that round | Prevents mid-round changes silently rewriting every handicap. |
| Rules panel opens by default on fresh install | An earlier collapsed-by-default version was invisible to the user. Discoverability beat screen economy. |
| Trip tab has no embedded/live map, no editable schedule | Live map/traffic needs a runtime network call, which breaks the offline/one-file rule. Instead a "Directions" button deep-links to Apple Maps. `SCHEDULE` is static like `ROUNDS` — update it directly in the HTML (e.g. once the flight home time is known) rather than adding a Setup UI for it. |
| Trip tab's position (`tripSel`) is never persisted | Deliberately excluded from `S`/`localStorage`/the backup codec, unlike `S.tab`/`round`/`hole`. It must reset to "current/next" on every fresh app open, only holding a manual scroll position within a session. |

## Verification status

The source spreadsheet was audited exhaustively and **all of it reconciles**: par sums, stroke
indexes, the pips rows against the handicap formula, and per-hole stroke allocation across all
432 holes. All 18 course/tee rating and slope pairs were checked against BlueGolf's course
database and match. `tools/verify_courses.py` re-runs the spreadsheet half of that audit if the
data ever changes.

Yardages vary by a few yards between sources. Yardage is display-only and never enters a
calculation.

## Known open items

- Hosted on Netlify (connected to the GitHub repo, auto-deploys on push to `main`), via
  `netlify.toml`. This makes `localStorage` fully reliable and lets "Add to Home Screen" behave as
  a proper standalone web app.
- No service worker. Offline currently relies on the browser cache plus home-screen behaviour.
- Not tested on the actual device in actual sun. Open questions: whether the score steppers are
  fast enough with a glove on, and whether the plum reads too strong outdoors.
- There's a stray, stale root-level `index.html` in the repo (predates the Trip tab and the
  `dist/`-based Netlify build) — worth deleting once the `netlify.toml` build is confirmed
  working, to avoid two divergent copies of the app.
- Ideas raised but not built: putts/fairways tracking, multiple editors (current sync is one
  editor, many read-only viewers).

## Style notes

Terse ES5-flavoured JavaScript, `var` throughout for
consistency with the existing code. Match the surrounding style rather than modernising piecemeal.
