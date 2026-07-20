# Mile High Invitational

Scoring app for a four-player, six-round golf trip near Denver. One HTML file, no build, no
dependencies, works offline on an iPhone.

## Run it

Open `mile_high_invitational.html` in a browser or the latest version at https://mile-high-invitational.netlify.app/ -- that's it.

On the phone: put it at an https URL (drag onto vercel.com/drop or Netlify Drop), open in Safari,
then Share → Add to Home Screen. Opening it straight from the Files app works but `localStorage`
is unreliable on `file:` origins — the app detects this, warns, and falls back to the URL hash and
the backup code.

## Test

```bash
node test/engine.test.js         # 77 checks, no dependencies
python3 tools/verify_courses.py  # re-audits the spreadsheet, needs openpyxl
```

## Files

| | |
|---|---|
| `mile_high_invitational.html` | the entire app |
| `CLAUDE.md` | context for Claude — architecture, constraints, decisions already settled |
| `SPEC.md` | tournament rules and verified course data |
| `test/engine.test.js` | scoring engine tests |
| `tools/verify_courses.py` | spreadsheet audit |
| `mile_high_invitational.xlsx` | original source of truth for rules and course data |

## Picking up in Claude Code

`CLAUDE.md` loads automatically. A good opening message:

> Read CLAUDE.md and SPEC.md. This is a single-file golf scoring app that's already working and
> verified — I want to keep iterating on it. Run `node test/engine.test.js` to confirm the
> baseline passes before changing anything.

## Where it stands

Working and verified. Scoring engine reproduces the source spreadsheet exactly across all 432
holes; all 18 course/tee ratings confirmed against BlueGolf.

Not yet done: hosted anywhere, tested on the actual phone in actual sunlight. Open ideas in
`CLAUDE.md` under "Known open items".
