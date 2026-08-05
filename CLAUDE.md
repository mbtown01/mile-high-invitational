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
mile_high_invitational.html   the entire application (~1.5 MB — most of that is embedded base64
                               images: logo, 4 player face crops, 4 champion/"jacket" photos, the
                               pre-tournament group photo, the leaderboard background, and 6 round
                               confirmation receipts; see Architecture below)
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
assets/                        source images (logo, player photos, group photo, leaderboard
                               background) — not read by the app at runtime, everything needed
                               from them is already embedded as base64 in the HTML. Kept only so
                               they can be re-cropped/swapped later; safe to ignore.
                               leaderboard.png is the original 2MB source; leaderboard_optimized
                               .jpg (1160x869, ~198KB) is what's actually embedded as LB_BG — if
                               you ever regenerate it, re-measure the row/column coordinates in
                               drawLeaderboard() (search "leaderboard canvas") against the new
                               file rather than assuming they still line up.
mile_high_invitational.xlsx   original source spreadsheet — see "Verification status" below
example-backup-codes.md       hand-built backup codes for previewing the Standings "Tournament
                               Champion" reveal (one per player winning outright, plus one
                               engineered tie resolved by the round 6 net tiebreak). Reference
                               only — paste into Setup → Restore to load one. If you regenerate
                               codes like these, re-verify with the actual encode()/decode()
                               round-trip before handing them out; a single mistyped digit here
                               once produced a silently-wrong tournament outcome.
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
   Right after that: **`LOGO`, `FACES` (keyed A–D, tight face crops), `HERO` (keyed A–D, full
   "gold jacket" photos for the champion reveal), `GROUP`, `LB_BG`, `RECEIPTS`** (keyed 1–6 by
   round number, tee-time confirmation email screenshots) — base64 data-URI image constants.
   Same static-data status as `ROUNDS`; source originals live in `assets/` (or, for `RECEIPTS`,
   were extracted directly from the embedded images on each course tab of
   `mile_high_invitational.xlsx` — cross-checked against `SCHEDULE`'s `confirm` numbers, all six
   matched exactly). This is where nearly all of the file's size comes from.
2. **State** — a single global `S`. Players, lock flag, selected tees, scores, UI position.
3. **Storage** — three layers, see below. Right after it: **editor/viewer sync** — `EDIT_TOKEN`/
   `EDITOR` (identity, from a `?edit=` URL token), `pushState()`/`pullState()`/`applySynced()`
   (best-effort push-on-save for the editor, poll-on-load for viewers, hitting the
   `netlify/functions/sync.js` endpoint). See the "Constraints" offline carve-out above.
4. **Engine** — `R()`, `ch()`, `pipsOf()`, `net()`, `stbl()`, `computeRound()`, `standings()`,
   plus `tripAutoIdx()`/`tripIdxNow()`/`fmtCountdown()` for the Trip tab, plus
   `roundsComplete()`/`pointsAwarded()`/`officialWinner()` for the Standings tab's three-way
   photo/canvas swap — see the dedicated note on `officialWinner()` below, it deliberately does
   **not** reuse `standings()`'s sort. All pure functions of `S` (and, for the trip helpers, the
   wall clock).
5. **Render** — `viewTrip()`, `viewPlay()`, `viewCard()`, `viewStand()`, `viewSetup()` return
   HTML strings, sharing two small helpers: `tabHeadHtml(eyebrow,title)` (the eyebrow/title/logo
   row every tab's header starts with) and `roundHeadHtml(sub)` (the round-picker dropdown, used
   by `viewPlay()`/`viewCard()` only). Full re-render on every interaction. No virtual DOM, no
   diffing, no event listeners — inline `onclick` handlers calling global functions.
   `viewSetup()` shows viewers a read-only subset (handicap indexes, course handicaps, rules in
   force) and hides the rest (lock/unlock, saving status, backup code, restore, export, erase) —
   see the Decisions table below. `viewTabs()` lists Setup for everyone now; only its *contents*
   branch on `EDITOR`.
6. **Actions** — mutate `S`, call `render()`. The data-mutating ones (`setTee`, `bump`, `setPar`,
   `setIdx`, `toggleLock`, `wipe`, `restore`) start with `if(!EDITOR)return;` — cheap defense in
   depth, though the real security boundary is the server-side token check in
   `netlify/functions/sync.js`, since a client-side flag can always be bypassed via devtools.

### The `R(n)` indirection matters

Never read `ROUNDS[n-1]` directly for anything score-related. Call **`R(n)`**, which resolves the
round against the *currently selected tee* and returns a flattened object with the right
`rating`, `slope`, `par`, `pars`, `idx`. Reading `ROUNDS` directly will silently use the wrong
tee's data.

`R()` and `pipsCached()` are memoised in `_rc` / `_pc`. **Both caches must be cleared whenever a
handicap index or tee selection changes.** `save()` clears them; `setTee()` clears them
explicitly. If you add another mutation path that touches indexes or tees, clear them there too.

### Two different tiebreaks — don't merge them

`standings().arr`'s sort (used for the everyday leaderboard list on Standings) breaks ties
**alphabetically by name** — deliberate, for a calm, stable-looking list while the tournament is
still in progress. `officialWinner()` (used only for the end-of-tournament champion reveal)
breaks ties using the **real tournament rule**: lowest net score in round 6, then round 4, then
round 2 (see SPEC.md / the "Tiebreak" card on Standings). These can disagree — e.g. two players
tied on points might list in one order but the *actual* champion is the other one. This is
correct, not a bug: don't "simplify" `officialWinner()` to just read `standings().arr[0]`, and
don't change `standings()`'s tiebreak to match the official rule (that was tried first and made
the casual list feel arbitrarily ordered instead of intuitive-alphabetical).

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
3. **Backup code** — `encode(S)` / `decode(str)`. ~485 chars, format `MHI3`. The entire
   tournament as one line of text the user can paste anywhere.

**Why three:** `localStorage` throws a SecurityError when the origin is `file:` scheme, which is
exactly how someone opens an HTML file from the iOS Files app. Don't remove the fallbacks.

**`load()` self-heals missing fields.** A real device once had a saved state missing `S.tees`
entirely (predates the tee-selection feature, or otherwise corrupted) — every *read* path
(`R()`) already tolerated this via a defensive fallback, but `setTee()`'s *write* path
(`S.tees[n]=i`) didn't, and threw silently on tap with no visible error. `load()` now does
`if(!s.tees)s.tees=dfltTees()`, same pattern as the pre-existing `if(!s.saved)s.saved=0`. If you
add another required field to `S`, give it the same treatment here rather than assuming
`blank()`/`decode()` are the only ways state gets constructed.

**If you change the state shape, bump the codec.** `decode()` currently accepts `MHI1`
(pre-tee-selection), `MHI2` (pre-spicy-mode), and `MHI3`. Keep older versions loading — the user
may be restoring a code they texted themselves days earlier.

**Dark mode lives outside all of this, on purpose.** `DARK` (search for "local UI preference:
dark mode") is a fourth, independent `localStorage` key (`mhi_dark`) — not a field on `S`. It's
never read/written by `encode()`/`decode()`/`load()`/`blank()`, and `applySynced()` doesn't touch
it either. That's deliberate: dark mode is a per-device display setting, not tournament data —
the editor and every viewer each pick their own, and it must survive (or not survive) independent
of whatever backup code gets restored or whatever the sync poll pulls in. If you ever find
yourself tempted to fold it into `S` "for consistency," don't — that would make it sync to every
viewer from the editor's device, which is the opposite of what was asked for.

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
    `--t1bg` / `--t2bg`, re-check the ratio. Dark mode's `html.dark{...}` block (see below) has
    its own `--t1bg`/`--t2bg` recomputed for a dark ground with a ~1.63 gap — check *that* pair
    too if you touch it, the light-mode ratio doesn't cover it.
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
| Default tee = "closest to 6200" for all six rounds, **except round 6** | Includes Bear Dance White, changed from the spreadsheet's White/Blue. Round 6 (Colorado National) is a deliberate exception, `pos: "as played"` — see the Verification status note below on the Copper/Silver mislabeling found after the trip. Its default tee is picked because it's what was actually played, not because it's closest to 6200 (it isn't — 5420 yds). |
| Tees lock once any score exists in that round | Prevents mid-round changes silently rewriting every handicap. |
| Rules panel (`S.rules`) starts open in `blank()`, but `go()` force-collapses it on every re-entry to Play from another tab | The `blank()` default of `true` is a vestige of an earlier collapsed-by-default version that was invisible to a first-time user — discoverability beat screen economy. That still governs the very first time a fresh install lands on Play. But `S.rules` persists across tab switches like the rest of `S`, so without the `go()` guard it would silently stay expanded (or collapsed) indefinitely based on whatever it was last set to. User override: closed is now the expected state every time you arrive at Play from elsewhere, even the first time — same "manual state only holds while you stay on the tab" pattern as `tripSel` above, not tournament data, so no `if(!EDITOR)` guard needed. |
| Trip tab has no embedded/live map, no editable schedule | Live map/traffic needs a runtime network call, which breaks the offline/one-file rule. Instead a "Directions" button deep-links to Apple Maps. `SCHEDULE` is static like `ROUNDS` — update it directly in the HTML (e.g. once the flight home time is known) rather than adding a Setup UI for it. |
| Trip tab's position (`tripSel`) is never persisted, and resets on every re-entry to the tab | Deliberately excluded from `S`/`localStorage`/the backup codec, unlike `S.tab`/`round`/`hole`. Resets to "current/next" (`tripSel=null`) on a fresh app open, and also every time `go('trip')` is called *from a different tab* — see the guard in `go()`. A manual scroll (`tripPrev`/`tripNext`/`tripGo`) only holds while you stay on the Trip tab; switching to Play/Scorecard/etc. and back snaps it forward again. This is intentional: the owner wants a glance at Trip mid-tournament to always show what's coming up next, not wherever he last scrolled. |
| `?edit=<token>` is left in the URL, not scrubbed | Reversed from an earlier version that stripped it via `history.replaceState` right after caching it. That broke "Add to Home Screen" — Safari captures whatever URL is visible at the moment you tap Share, and the app was scrubbing the token before the user could ever get there, so the saved icon always launched read-only. For this app's threat model (a friendly private trip, not adversarial) a token sitting in the address bar is an acceptable tradeoff. Don't reintroduce the scrub. |
| Trip tab's per-stop card: fixed row order (venue/kind → Directions → "Event starts in" countdown → confirmation # → drive → notes), unified countdown wording, and minutes-in-countdown only for tee events | Iterated several times to this exact order — Directions was originally last, got promoted to 2nd because a friend actually driving needs it before anything else on the card. The countdown wording used to be "Tee time in" for every kind (including arrivals and hotel check-ins, which made no sense) and "Boarding in" specifically for departures; both are now unified as "Event starts in". `fmtCountdown(ms, showMin)` takes an optional second arg — multi-day countdowns normally collapse to "3d 4h" with no minutes, but tee events pass `showMin=true` so they read "3d 4h 22m" instead, since golfers care about the minutes and other stops don't. |
| Trip tab's "Full itinerary" table shows only the short weekday (`Sat`/`Sun`/`Mon`/`Tue`), not the fuller "Sat, Aug 1" / "Tue, after round" strings `SCHEDULE.day` actually holds | Derived via `e.day.slice(0,3)` — every `SCHEDULE` entry's `day` field happens to start with its weekday abbreviation already, so no new data or date math was needed. Deliberately scoped to just this table: the current-stop card above it still shows the full `ev.day` string (e.g. "Sat, Aug 1 · 2:30 PM"), since that fuller context is worth keeping there. The date column's `.rk` cell gets an inline `flex-basis:84px` override (default is 68px, shared with the Rules panel's unrelated use of `.rk`) so times like "10:15 AM" don't wrap. |
| Only the departure `SCHEDULE` entry has a real `address` (`8500 Peña Blvd, Denver, CO 80249`); arrival still doesn't | The Directions button only appears when `ev.address` is set. Departure is somewhere you actually drive *to*, so a Directions link is meaningful; arrival is where you land, not a driving destination — it already had no `drive` block either, for the same reason. Don't add an address to arrival "for consistency"; there's nothing to drive to yet at that point in the trip. |
| Tab order is Standings, Play, Scorecard, Trip, Setup; Standings is the default tab | Standings (with the pre-tournament group photo / post-tournament champion reveal) is meant to be the "landing" screen. Applies to `blank()`'s default only — an existing device with saved state keeps whatever tab it last had open, per the normal `S.tab` persistence behavior; this was a deliberate choice to preserve mid-round resume convenience, not an oversight. |
| Card tab renamed "Scorecard" | Both the tab-bar label and the in-page eyebrow now read "Scorecard" — they're deliberately kept identical so the eyebrow always matches the tab you're on (same reasoning applied to Standings' eyebrow, which used to say "Overall"). |
| Standings shows a group photo pre-tournament, individual "gold jacket" champion photo post-tournament | Swap is driven by `roundsComplete()`. Sized differently on purpose: the group photo is unconstrained (full original aspect ratio, can push the leaderboard below the fold) per explicit user preference over an earlier cropped/height-capped version; the champion photo is capped (`max-width:260px`) since it appears alongside the leaderboard, not in place of it. |
| Standings has a *third* image state mid-tournament: a `<canvas>` with the `LB_BG` leaderboard background, live standings drawn on top | `pointsAwarded()` gates it, sitting between the pre-tournament group photo and the post-tournament champion reveal — `viewStand()`'s branching is `roundsComplete() → HERO` / `else pointsAwarded() → canvas` / `else → GROUP`. `pointsAwarded()` deliberately requires a *complete front nine for all four players in some round*, not just "any score entered anywhere" — that's the earliest point the scoring formats actually pay out points (Nassau/singles rounds pay per 9), so one stray hole shouldn't flip Standings over before there's real data to show. Drawing happens in `drawLeaderboard()` (search "leaderboard canvas"), called from `render()` right after `viewStand()` sets `innerHTML` — it has to be imperative (`ctx.fillText`) since `viewStand()` only returns an HTML string, not real DOM. Row/column pixel coordinates (`ROW_Y`/`NAME_X`/`POINTS_CX`, plus `POS_CX`/`POS_X0`/`POS_X1`/`ROW_HALF` for the position column) were measured directly against the embedded background image, not computed from CSS — if the background image changes, they need re-measuring, not just resizing. Player order and point values reuse `standings()` (the same casual/alphabetical-tiebreak sort as the `.lb` rows that used to sit below it — see below, that box is gone now), not `officialWinner()`. The position column is also fully redrawn: the source image only has plain 1/2/3/4 baked in, which can't express ties, so `drawLeaderboard()` paints a same-color rectangle over each row's digit and draws its own label from `rankLabels()` (standard competition ranking — ties share a "T"-prefixed label, e.g. two tied for 1st render "T1"/"T1" and the next player is "3", not "2"; pure and unit-tested independent of canvas). Text color/font are a placeholder (`#011C3B`, system sans-serif) pending real font files from the owner. Guarded by `if(typeof window==="undefined")return;` (same pattern as `pushState`/`pullState`) so it's a no-op under the Node test harness, which stubs `document` but not `Image`/canvas. |
| The `.lb` leaderboard-rows box (face avatar + name + progress bar per player) below the Standings image was removed entirely | Superseded by the leaderboard canvas above, which now draws the same information (name + points) directly onto the image. Removed unconditionally across all three Standings states, not just the mid-tournament canvas one — pre-tournament and post-tournament no longer show a compact all-4-players list; total points remain visible in the "Points by round" table's "Tot" column further down the tab. The `.lb`/`.bar` CSS rules were deleted as dead code; `.face` was kept since Play tab rows still use it. |
| Player names (`DEF`'s `A`/`B`/`C`/`D` → Mike/Mark/Noah/Nate) are locked constants, not editable in Setup | `FACES`/`HERO` are real photos of specific people, keyed by the same `A`–`D` letters — an editable name field let the Setup tab drift out of sync with whose photo actually shows (rename player A and Mike's face still displays, now mislabeled). Setup now renders the name as static text; `setName()` was removed entirely, and `decode()` ignores the names field a backup code carries (kept only for `MHI1`/`MHI2`/`MHI3` codec backward-compatibility) rather than letting a hand-edited or stray code rename anyone. If a future trip has different players, treat that as a new `DEF`/`FACES`/`HERO` edit, not a runtime rename feature. |
| Setup tab is visible to viewers, but only three read-only sections (handicap indexes, course handicaps, rules in force) | Reversed from the original sync-feature design, which hid Setup entirely for `!EDITOR`. Viewers now get to see everyone's handicaps and the rules without needing edit access; the index `<input>`s render `disabled` for a viewer (on top of `setIdx()`'s existing `if(!EDITOR)return;` guard) so they read as informational, not interactive. Everything else in `viewSetup()` — lock/unlock, saving status, backup code, restore-from-code, export, erase-all-scores — stays behind an `if(EDITOR){...}` block, since those are all editor-only concerns (a viewer has no local state worth backing up, and erase/restore/lock are write operations gated server-side anyway). |
| Tab bar icons: 🏆 Standings, ⛳ Play, 📋 Scorecard, 🧭 Trip, ⚙️ Setup — Setup's gear has a trailing `️` (variation selector-16) that looks redundant but isn't | Without it, `⚙` (gear) renders as a flat monochrome text glyph — it's one of the few emoji-capable characters that defaults to *text* presentation, unlike the other four which are always full-color. The `️` forces emoji presentation so all five tab icons read as consistently-sized, full-color glyphs instead of Setup's looking smaller and washed-out next to the rest. Don't "clean up" that trailing character thinking it's a stray escape. |
| Dark mode toggle in Setup is shown to everyone, editor and viewers alike, unconditionally | It's a display preference, not tournament data — sits outside the `if(EDITOR)` block entirely (see the "Appearance" card in `viewSetup()`) rather than being restricted like the rest of Setup. Backed by its own `localStorage` key (`mhi_dark`), not `S` — see the dedicated note in the Storage section above for why it must never move into `S`. |
| Round confirmation receipts (`RECEIPTS`) render as a plain `<img>` directly on the Trip tab, not a link | Two approaches were tried and abandoned before landing here. First, `<a href="data:...jpeg;base64,..." target="_blank">`: WebKit blocks `data:` URLs as the target of a new tab/window (phishing/tabnabbing prevention), so this silently opened a blank tab. Second, the same link without `target="_blank"` (same-tab navigation, which isn't subject to that restriction): still didn't work reliably in practice, cause not fully diagnosed, and not worth chasing further. Given that, the simplest fix was to stop linking entirely — `viewTrip()` now embeds `<img src="RECEIPTS[ev.round]">` directly in its own card, gated on `ev.round` (so only tee stops get one), positioned after the main per-stop card and before "Full itinerary." Native pinch-zoom on this inline image is still blocked by the app's `maximum-scale=1` viewport meta (same reasoning as before — an in-page image isn't its own document, so it doesn't escape that restriction) — that tradeoff was accepted implicitly when the link approach was dropped; revisit if the user asks for zoom again. Earlier iterations also tried a single link row (matching the "Event starts in" line) and, before that, a standalone multi-row "Round confirmations" table — both superseded, don't reintroduce either. |
| Standings has a "Reality check" card — snarky, deterministic win-probability commentary per player, hidden once `roundsComplete()` | `winBucket(k)` sorts each player into `preseason`/`uncatchable`/`sweating`/`tied`/`alive`/`dead` using simple points-vs-remaining-field math (`FIELD_PTS - awarded`), **not** a full simulation of every possible Nassau/singles/medal outcome — deliberately approximate, this is trash talk, not a solver. `snarkLine(k)` picks from a pool of hand-written lines per bucket (7–9 each, after the user asked to make it "snarker" with more variety — tone: "no mercy, but PG-13" per explicit user direction — golf-specific jabs using `capCount(k)` net-double counts and `roundsLeftCount()` rounds remaining, nothing genuinely mean-spirited). The pick is **deterministic**, seeded off `holesScoredCount()` (total holes scored across the whole tournament) combined with the player's key — not `Math.random()`. This was a specific, deliberate choice: `render()` fires on almost every interaction, so a truly random pick would make the line reshuffle on an unrelated tab switch or button tap, which reads as broken rather than fun. Seeding off holes-scored means the line only changes when someone actually enters a score, evolving through the round the way the user wanted ("changing every time we complete another hole") without flickering on renders where nothing scoring-related happened. If you add more lines, keep each bucket's pool at 6+ (there's a test guarding that) and stick to golf/scoreboard material — not personal. A handful of `alive`/`dead` lines reference `s.cap` directly (e.g. "racked up N net doubles and is STILL alive") — those are tagged `.needsCap=true` right after `SNARK` is built, and `snarkLine()` filters them out of the pool whenever `capCount(k)` is 0, since "0 net doubles, impressive" reads backwards instead of as a jab. If you add another cap-referencing line, tag it the same way. |
| Reality check has a second, R-rated commentary pool (`SNARK_R`), toggled by "Spicy mode" in Setup | Explicit user request for a raunchier-but-still-funny mode alongside the existing PG-13 `SNARK` pool. `SNARK_R` mirrors `SNARK` exactly — same six bucket keys, same `function(n,s){...}` line shape, same `.needsCap` tagging convention for cap-referencing lines (`SNARK_R.alive[3]`, `SNARK_R.dead[3]`, `SNARK_R.dead[6]`) — so `snarkLine()` just picks `S.spicy ? SNARK_R[...] : SNARK[...]` and everything downstream (seeding, the needsCap filter) is unchanged. Content is crude/roasting per direction from the user ("R rated... and of course funny") but deliberately has **no actual profanity or slurs** — still golf/scoreboard material about these four guys, just meaner, not genuinely cruel. Unlike dark mode, this is **tournament data, not a per-device preference**: `S.spicy` lives in `S`, defaults to `false` in `blank()`, self-heals via `load()`'s `if(s.spicy===undefined)` guard (same pattern as `S.tees`), and travels in the backup codec. Toggled only by the editor (`toggleSpicy()`, gated `if(!EDITOR)return;` like the other action functions) from a new "Reality check" card in Setup, inside the existing `if(EDITOR){...}` block — a viewer never sees the toggle, but does see its effect, since `render()`'s existing `save()`/`pushState()` call syncs `S.spicy` to every viewer the moment the editor flips it, same as any other score/lock change. **Bumped the codec to `MHI3`** (adds one `S`/`N` field right after the tees field, before the scores field) — `decode()` still accepts `MHI1` and `MHI2`, both falling back to `spicy: false`, per the existing "keep older versions loading" rule. If you add more spicy lines, keep `SNARK_R[bucket].length >= 6` (there's a test guarding both pools) and keep the two pools' bucket keys in sync — `snarkLine()` assumes they always match. |

## Verification status

The source spreadsheet was audited exhaustively and **all of it reconciles**: par sums, stroke
indexes, the pips rows against the handicap formula, and per-hole stroke allocation across all
432 holes. All 18 course/tee rating and slope pairs were checked against BlueGolf's course
database and match. `tools/verify_courses.py` re-runs the spreadsheet half of that audit if the
data ever changes.

Yardages vary by a few yards between sources. Yardage is display-only and never enters a
calculation — **except this doesn't hold if the mismatch is bad enough to point at the wrong tee
entirely**, which is exactly what happened at Colorado National (see below); a "few yards"
mismatch is safe to ignore, a several-hundred-yard one is a sign the wrong row got transcribed.

**Known correction — Colorado National, round 6 (found after the trip, from the group's actual
scorecard):** the spreadsheet's "Copper" entry (68.3/119/6087 yds) was a mislabeled transcription
of the course's real **Silver** tee. The real **Copper** tee — what the group actually played — is
70.8/125/5420 yds, a materially shorter and differently-rated tee, not just an off-by-a-few-yards
rounding difference. `Gold/Copper` (70.1/126/6444) was likewise actually `Gold/Silver`. The round-6
`tees` array in `ROUNDS` has been corrected to the real course/scorecard names and numbers (now
`Copper/Jade` / `Copper` / `Silver`), with `Copper` (index 1, still the default) holding the
corrected as-played values. Verified this correction does **not** change the tournament outcome —
recomputed round 6 with the corrected rating/slope and the points, standings, and champion (Mike,
36 pts) all came out identical; raising everyone's course handicap by a similar amount preserved
the relative net-score order. This is the one tee triple in the file that was *not* re-validated
against BlueGolf after the fix (BlueGolf was the original — apparently also-wrong — source); it's
sourced from the group's own photographed official scorecard instead, which is stronger evidence
for what was actually on the ground that day. The other 5 courses' tee data have not been
re-audited against physical scorecards — this fix was scoped to the one course flagged by the
owner, not a full re-verification.

## Known open items

- Hosted on Netlify (connected to the GitHub repo, auto-deploys on push to `main`), via
  `netlify.toml`. This makes `localStorage` fully reliable and lets "Add to Home Screen" behave as
  a proper standalone web app.
- No service worker. Offline currently relies on the browser cache plus home-screen behaviour.
- Not tested on the actual device in actual sun. Open questions: whether the score steppers are
  fast enough with a glove on, and whether the plum reads too strong outdoors.
- **`EDIT_TOKEN` (Netlify env var) has not been confirmed set correctly.** The sync endpoint is
  confirmed live and correctly enforcing the check — `GET /api/sync` returns 200, `POST` without
  a valid token returns 403 (not the 502 it threw before the root `package.json` fix) — but that
  403 would look identical whether `EDIT_TOKEN` is unset or just doesn't match what the client
  sent. A real end-to-end authenticated write (correct token → 200 → GET reflects it) has not
  been verified. If editor→viewer sync still doesn't work after confirming the token is set in
  the Netlify dashboard and matches the `?edit=` link in use, check this next.
- Ideas raised but not built: putts/fairways tracking, multiple editors (current sync is one
  editor, many read-only viewers).

## Style notes

Terse ES5-flavoured JavaScript, `var` throughout for
consistency with the existing code. Match the surrounding style rather than modernising piecemeal.
