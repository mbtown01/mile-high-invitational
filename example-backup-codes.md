# Example backup codes

Test codes for previewing Standings tab states — the "Tournament Champion" reveal (see
`roundsComplete()` / `officialWinner()` in `mile_high_invitational.html`) and the mid-tournament
leaderboard canvas (see `pointsAwarded()` / `drawLeaderboard()`). Most codes below represent a
**complete** tournament (all 6 rounds fully scored), so pasting one in immediately triggers the
champion image; one is deliberately partial to preview the in-progress leaderboard instead.

**To use**: open the app as editor, go to **Setup → Restore from a code**, paste one of the codes
below, and tap **Restore this tournament**. This replaces whatever is currently on the device —
grab your own backup code first if you want to get back to it afterward.

All codes start everyone at net par in every round (a full field of ties) and then nudge one or
two holes just enough to produce the labeled outcome — they're synthetic, not realistic
scorecards.

## Final tournament results

```
MHI3|Mike~Mark~Noah~Nate|20~4.9~13~14.2|U|101111|S|547794465663696636444474444443543426646653454444755446536474384666554646546455665453654636433555354442555335434546565463354446645765454465564456675766752465657847554656545544547545763436673546457848684777564545467636673435555575466369554544546645546535754635358548665458763545557548536449438474543474564545446354444656443335446557454555563544658576565555555445584544663534435467464543433445535444565335653765535457465636464346355556
```

## Mike wins outright

Mike gets a one-stroke edge on round 6, hole 1 — a clear, undisputed leader in total points, no
tiebreak needed.

```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|535565465553655536434454355443544435534464365453545436534564465453645536545565465564556545435455354453445534535465355463455535545565355464555535564555554546455646463445443535345535564545443535445545564555453535455645654545557546546456643434446435436345643535456436536346653535556536536356546565554565564545436464443454463434436565453464563534536565553565563534465545653556546345454435543445435344465445543455436345465445653456446345
```

## Mark wins outright

Same idea, edge given to Mark instead.

```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|535565465553655536434454355443544435534464365453545436534564465453645536545565465564556545435455354453445534535465355463455535545565355464555535564555554546455646463445443535345535564545443535445545564555453535455645654545557546546456643434446435436345643535456436536346653535556536536356546565554565564545436464443454463434436565453464563534536565553565563534565545653556546345354435543445435344465445543455436345465445653456446345
```

## Noah wins outright

Same idea, edge given to Noah instead.

```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|535565465553655536434454355443544435534464365453545436534564465453645536545565465564556545435455354453445534535465355463455535545565355464555535564555554546455646463445443535345535564545443535445545564555453535455645654545557546546456643434446435436345643535456436536346653535556536536356546565554565564545436464443454463434436565453464563534536565553565563534565545653556546345454435543445435344365445543455436345465445653456446345
```

## Nate wins outright

Same idea, edge given to Nate instead.

```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|535565465553655536434454355443544435534464365453545436534564465453645536545565465564556545435455354453445534535465355463455535545565355464555535564555554546455646463445443535345535564545443535445545564555453535455645654545557546546456643434446435436345643535456436536346653535556536536356546565554565564545436464443454463434436565453464563534536565553565563534565545653556546345454435543445435344465445543455436345365445653456446345
```

## Mike and Mark tied at 34 points — resolved by round 6 net

Mike and Mark end up **exactly tied** on total points (34 each). Noah and Nate are well behind
(26/25), not part of the tie. The tiebreak rule — lowest net score in round 6, then round 4, then
round 2 — resolves it at the very first check: Mike's round 6 net (69) beats Mark's (72), so Mike
is the official winner even though the leaderboard shows them level on points.

```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|535565465553655536434454355443544435534464365453545436534564465453645536545565465564556545435455354353445534535465355463455535545565355464555535564555554546455646463445443535345535564545443535445545564555453535455645654545557546546456643434446335436345643535456436536346653535556536536356546565554565564545436464443454463434436565453464563534536565553565563534265545653556546345454435543445435344565445543455436345665445653456446345
```

## Rounds 1-3 complete, rounds 4-6 not yet started

Halfway through the trip: rounds 1-3 are fully scored (with birdies, bogeys, and a double bogey
mixed in), rounds 4-6 have no scores at all. `pointsAwarded()` is true but `roundsComplete()`
is false, so Standings shows the mid-tournament leaderboard canvas (not the pre-tournament group
photo, and not the post-tournament champion reveal). Current standings after 3 rounds: Noah 20,
Mike 18, Nate 18, Mark 8.

```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|535445374544554536424444344544555446544555455442554425445464464543445436443464454552456435534355364463535534435444455444444444524554345463346424443543453535354636563554553424243544552454343444445525464445544335334434........................................................................................................................................................................................................................
```

## Reality check buckets

Six codes, one per `winBucket()` outcome (`preseason`/`tied`/`sweating`/`alive`/`uncatchable`/`dead`)
— for previewing the Standings tab's "Reality check" card in each state. Each was built by
scripting the actual `encode()`/`decode()` functions (never hand-typed) and every code below
round-tripped cleanly through `decode(encode(s))` before being pasted in here.

Since `snarkLine()`'s pick is seeded off total holes scored, the exact line shown for a given
player/bucket combination is fixed by the code — reloading the same code always shows the same
line, and only re-scoring a hole changes it. The "dead" code deliberately gives Nate two capped
(net-double-or-worse) holes, so its line is the cap-referencing one — worth checking specifically,
since a bug fixed this session made "0 net doubles, impressive" show up nonsensically when a
player had zero caps; the other alive/dead codes below have 0 caps and should never show a line
that mentions net doubles.

**preseason** — nothing scored yet, all four players preseason:
```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|................................................................................................................................................................................................................................................................................................................................................................................................................................................
```

**tied** — round 1 complete as a full 4-way net-par tie, all four players tied for the lead:
```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|535565465553655536434454355443544435534464365453545436534564465453645536........................................................................................................................................................................................................................................................................................................................................................................
```

**sweating** — round 2 only, Mike alone in front with 5 rounds still to play:
```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|........................................................................434454354453445434435455354453445534535465355463455535545565355464555535................................................................................................................................................................................................................................................................................................
```

**alive** — rounds 1-2 done, Mike leads modestly (also shows "sweating"), everyone else alive with
4 rounds left:
```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|535565465553655536434454355443544435534464365453545436534564465453645536434454354453445434435455354453445534535465355463455535545565355464555535................................................................................................................................................................................................................................................................................................
```

**uncatchable** — Mike sweeps rounds 1-5 outright; only round 6's 15 points are left, nowhere near
enough for anyone else to catch him (also shows "dead" for the other three):
```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|424454354442544425323343244332433324534464365453545436534564465453645536434454354453445434435455354453445534535465355463455535545565355464555535453444443435344535463445443535345535453434332424334434564555453535455645543434446435435345643434446435436345643535456436536346653535556536536356435454443454453434436464443454463434436565453464563534425454442454452423........................................................................
```

**dead** — Noah leads narrowly (shows "sweating"), Mark and Mike are alive, Nate is buried and out
of it with 2 capped holes (shows the net-double-referencing "dead" line):
```
MHI2|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|535565465553655536434454355443544435534464365453545436834564465453645536434454354453445434435455354453445534424354244463455535545565355464555535564555554546455646463445443535345535564545443535445545864555453535455645543434446546546456643434446324325234532424345436536346653535556536536356546565554565564545325353332343352323325454342353452423536565553565563534........................................................................
```

## Spicy mode preview

Same rounds-1-2 "alive" scenario as above (Mike leads modestly, everyone else still in it), but
with the new **Spicy mode** flag turned on (`S.spicy`, toggled from Setup → Reality check by the
editor — see the codec note below). Restoring this code shows the R-rated commentary pool
(`SNARK_R` in the code) instead of the default PG-13 lines, and the Setup tab's "Spicy mode"
toggle should read **On**.

Spicy mode is tournament data now, not a per-device thing like dark mode — it lives in `S.spicy`,
travels in the backup code (bumped the codec to `MHI3`; older `MHI1`/`MHI2` codes still load and
just default to spicy off), and syncs to every viewer the moment the editor flips it. Content is
crude/roasting per explicit direction, not actual profanity.

```
MHI3|Mike~Mark~Noah~Nate|18.7~4.9~10.3~14.2|U|111111|S|535565465553655536434454355443544435534464365453545436534564465453645536434454354453445434435455354453445534535465355463455535545565355464555535................................................................................................................................................................................................................................................................................................
```
