# Mile High Invitational — tournament specification

Authoritative rules. Derived from the owner's spreadsheet (`mile_high_invitational.xlsx`) plus
clarifications he gave directly, which override the spreadsheet where they conflict. Those
overrides are flagged **[owner]**.

## Players

Handicap indexes are editable in Setup, then locked for the trip. Player letters are fixed and
used throughout the code.

| Key | Name | Index |
|---|---|---|
| A | Mike | 18.7 |
| B | Mark | 4.9 |
| C | Noah | 10.3 |
| D | Nate | 14.2 |

## Rounds

119 field points total, 60 available to any single player.

| # | Day | Course | Format | Allowance | Teams | Pts/player | Field |
|---|---|---|---|---|---|---|---|
| 1 | Sat PM | Bear Dance | Team Nassau best ball match play | 0.90 | AB v CD | 12 | 24 |
| 2 | Sun AM | Plum Creek | Singles Stableford, two 9-hole matches | 0.95 | AC v BD | 8 | 16 |
| 3 | Sun PM | Arrowhead | Team Nassau best ball Stableford | 0.85 | AC v BD | 12 | 24 |
| 4 | Mon AM | Fossil Trace | Singles match play, two 9-hole matches | 1.00 | AD v BC | 8 | 16 |
| 5 | Mon PM | West Woods (Silo/Sleeping Indian) | Team Nassau aggregate net stroke play | 0.95 | AD v BC | 12 | 24 |
| 6 | Tue AM | Colorado National | Individual net medal championship | 0.95 | — | 8 | 15 |

## Handicapping

```
course handicap = round( ( index × slope / 113 + (rating − par) ) × allowance )
```

Rounded once, at the end, after the allowance is applied. Verified against all 24 player-rounds
in the spreadsheet's Pips rows.

**Allocation is full, not relative to the low man.** Strokes go by stroke index: base
`floor(ch / 18)` on every hole, plus one more on holes with index ≤ `ch mod 18`. Above 18, a
second stroke lands on index 1 and 2. Verified per-hole across all 432 holes.

**Plus handicaps** (possible from the shortest tees — Mark is −1 at Bear Dance White/Gold) give a
stroke *back*, starting at index 18.

## Max net double bogey

**[owner]** Applies in **every round**. The spreadsheet only stated it for rounds 4, 5 and 6.

```
capped net = min(gross − pips, par + 2)
```

## Stableford (rounds 2 and 3)

Standard scale, computed from the **capped** net score. Because of the cap, 0 is the floor.

| Net vs par | Points |
|---|---|
| Double bogey or worse | 0 |
| Bogey | 1 |
| Par | 2 |
| Birdie | 3 |
| Eagle | 4 |

## Format details

### Nassau rounds (1, 3, 5)

Three separate matches: front 9, back 9, total 18. Each pays **4 points to every player on the
winning side**, or 2 each if tied. 12 points per player.

- **Round 1 — best ball match play.** Team score on a hole is the *lower net score* of the two
  partners. Low team score wins the hole. Most holes won takes the segment.
- **Round 3 — best ball Stableford.** Team takes the *better net score* of the two partners, then
  converts that to Stableford points. Highest segment total wins. **[owner]** confirmed the
  conversion happens after taking the better net, not by comparing each player's points.
- **Round 5 — aggregate net stroke play.** Both partners' capped net scores are added on every
  hole. Lowest segment total wins.

### Singles rounds (2 and 4)

Each golfer plays two 9-hole matches, one against each opponent. **[owner]** confirmed the
pairings **rotate** between nines:

```
front 9:  T1P1 v T2P1   and   T1P2 v T2P2
back 9:   T1P1 v T2P2   and   T1P2 v T2P1
```

Concretely — round 2 (teams A,C v B,D): front is Mike v Mark and Noah v Nate; back is Mike v Nate
and Noah v Mark. Round 4 (teams A,D v B,C): front is Mike v Mark and Nate v Noah; back is Mike v
Noah and Nate v Mark.

Each 9-hole match pays 4 to the winner, 2 each if tied. 8 points per player.

- **Round 2** is decided on Stableford total over the nine.
- **Round 4** is decided on holes won, low capped net wins the hole.

### Round 6 — individual net medal

Lowest 18-hole capped net total wins. Points **8 / 4 / 2 / 1**. Tied players split their pooled
points — a two-way tie for 2nd gives each player (4+2)/2 = 3.

## Overall winner

Most points across all six rounds. Ties broken by lowest net score in round 6, then round 4, then
round 2.

## Tee selection

Each course carries three tee options. Default for every round is the tee marked *closest to
6200* in the source spreadsheet — **[owner]** including Bear Dance, which the spreadsheet had set
to White/Blue (one longer).

A round's tees lock as soon as any score is entered for that round.

## Verified course data

All ratings and slopes confirmed against BlueGolf's course database, which state golf
associations use for tournament administration. Defaults in **bold**.

| Round | Course | Tee | Yards | Rating / Slope | Par |
|---|---|---|---|---|---|
| 1 | Bear Dance | White/Gold | 5454 | 65.2 / 120 | 72 |
| 1 | Bear Dance | **White** | **6085** | **67.7 / 129** | 72 |
| 1 | Bear Dance | White/Blue | 6378 | 69.2 / 132 | 72 |
| 2 | Plum Creek | White | 5819 | 67.8 / 122 | 72 |
| 2 | Plum Creek | **Blue/White** | **6138** | **69.4 / 128** | 72 |
| 2 | Plum Creek | Blue | 6458 | 70.9 / 136 | 72 |
| 3 | Arrowhead | Silver Fox | 5902 | 67.8 / 132 | 70 |
| 3 | Arrowhead | **Arrowhead** | **6302** | **69.9 / 135** | 70 |
| 3 | Arrowhead | Black Bear | 6636 | 72.0 / 139 | 70 |
| 4 | Fossil Trace | Trike | 5925 | 67.9 / 122 | 72 |
| 4 | Fossil Trace | **Blue** | **6241** | **69.0 / 131** | 72 |
| 4 | Fossil Trace | T-Rex | 6577 | 70.9 / 137 | 72 |
| 5 | West Woods | Iron/Silver | 5949 | 68.2 / 125 | 72 |
| 5 | West Woods | **Iron** | **6252** | **69.4 / 131** | 72 |
| 5 | West Woods | Copper/Iron | 6503 | 70.8 / 139 | 72 |
| 6 | Colorado National | Copper/Silver | 5894 | 67.4 / 115 | 72 |
| 6 | Colorado National | **Copper** | **6087** | **68.3 / 119** | 72 |
| 6 | Colorado National | Gold/Copper | 6444 | 70.1 / 126 | 72 |

Par and stroke index are identical across all three tees at every course, which is how the source
spreadsheet is built. Hole-by-hole arrays live in the `ROUNDS` constant in the HTML.

Known source disagreements, both immaterial:

- West Woods' own website lists Silo/Sleeping Indian at 69.4/**127** rather than 69.4/**131**.
  Both produce identical course handicaps for all four players, so the discrepancy never surfaces.
- Yardages differ by a few yards between BlueGolf, 18Birdies and the spreadsheet. Yardage is
  display-only.
