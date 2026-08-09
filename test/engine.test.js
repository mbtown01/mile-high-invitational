/*
 * Mile High Invitational — engine tests
 *
 *   node test/engine.test.js
 *
 * There is no test framework and no build step. This file reads the single-file app, pulls the
 * <script> block out of it, stubs the browser globals the app touches, and evaluates it. The
 * real functions are then in scope and can be asserted against directly.
 *
 * Run this after every change. The final "render pass" case is the cheap smoke test that catches
 * syntax errors and undefined references, since nothing else compiles this code.
 */

const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------- harness

let pass = 0, fail = 0;
const failures = [];

function ok(name, cond, detail) {
  if (cond) { pass++; }
  else { fail++; failures.push(name + (detail ? '  ->  ' + detail : '')); }
}
function eq(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  ok(name, g === w, 'got ' + g + ', wanted ' + w);
}
function section(t) { console.log('\n\x1b[1m' + t + '\x1b[0m'); }

// ---------------------------------------------------------------- browser stubs

let storageBroken = false;
global.localStorage = {
  _d: {},
  getItem(k) { if (storageBroken) throw new Error('SecurityError'); return this._d[k] || null; },
  setItem(k, v) { if (storageBroken) throw new Error('SecurityError'); this._d[k] = v; },
  removeItem(k) { if (storageBroken) throw new Error('SecurityError'); delete this._d[k]; }
};
global.location = { hash: '' };
global.history = { replaceState: (a, b, url) => { global.location.hash = url; } };
global.document = {
  getElementById: () => ({ innerHTML: '', value: '' }),
  querySelector: () => null,
  createElement: () => ({ click() {} }),
  body: { appendChild() {}, removeChild() {} },
  documentElement: { classList: { _set: new Set(), toggle(cls, on) { on ? this._set.add(cls) : this._set.delete(cls); } } }
};
global.alert = m => { global._lastAlert = m; };
global.confirm = () => true;
global.decodeURIComponent = s => s;

const htmlPath = path.join(__dirname, '..', 'mile_high_invitational.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1].replace(/\nrender\(\);/, '');
eval(script);

// The rest of this suite exercises the app as the editor. Without this, EDITOR defaults to
// false (no location.search, no cached token in this harness), which would silently no-op
// every mutating action call below instead of failing loudly.
EDITOR = true;

function reset() {
  for (let r = 1; r <= 6; r++) for (const k of KEYS) S.scores[r][k] = new Array(18).fill(null);
  ROUNDS.forEach(r => { S.tees[r.n] = r.dflt; });
  KEYS.forEach(k => { S.players[k].index = DEF[k].index; S.players[k].name = DEF[k].name; });
  _rc = {}; _pc = {};
}

// ---------------------------------------------------------------- course handicaps

section('Course handicaps — spreadsheet Pips rows, longest tees');

// These are the values from the owner's spreadsheet, which used the longer tee at Bear Dance.
// Indexes here are the tee index within ROUNDS[n-1].tees.
//
// Round 6 is a deliberate exception: the spreadsheet's Colorado National "Copper" entry
// (68.3/119/6087) turned out to be a mislabeled transcription of the course's real "Silver" tee,
// discovered against the group's actual official scorecard after the trip. The real "Copper" tee
// (what was actually played) is 70.8/125/5420 — see the ROUNDS round-6 tees array and the
// matching CLAUDE.md note. R6's want values below are the corrected, as-played numbers, not the
// original (buggy) spreadsheet transcription.
const SHEET = {
  1: { tee: 2, want: { A: 17, B: 3, C: 8, D: 12 } },  // White/Blue
  2: { tee: 1, want: { A: 18, B: 3, C: 9, D: 13 } },
  3: { tee: 1, want: { A: 19, B: 5, C: 10, D: 14 } },
  4: { tee: 1, want: { A: 19, B: 3, C: 9, D: 13 } },
  5: { tee: 1, want: { A: 18, B: 3, C: 9, D: 13 } },
  6: { tee: 1, want: { A: 19, B: 4, C: 10, D: 14 } }
};
reset();
for (const n of Object.keys(SHEET)) {
  S.tees[n] = SHEET[n].tee; _rc = {}; _pc = {};
  for (const k of KEYS) eq(`R${n} ${DEF[k].name} course handicap`, ch(k, R(+n)), SHEET[n].want[k]);
}

section('Course handicaps — current defaults (Bear Dance moved to White)');
reset();
eq('R1 defaults on White 6085', KEYS.map(k => ch(k, R(1))), [15, 1, 7, 11]);
ok('every default tee is the "closest to 6200" option, except round 6\'s confirmed as-played override',
   ROUNDS.every(r => r.n === 6 ? r.tees[r.dflt].pos === 'as played' : r.tees[r.dflt].pos === 'closest to 6200'));

// ---------------------------------------------------------------- stroke allocation

section('Stroke allocation');
reset();
{
  const r = R(3), p = pipsCached('A', r);
  eq('R3 Mike pips sum equals course handicap', p.reduce((a, b) => a + b, 0), ch('A', r));
  ok('a handicap over 18 puts a second stroke on stroke index 1',
     p[r.idx.indexOf(1)] === 2, 'got ' + p[r.idx.indexOf(1)]);
  ok('no hole gets more than 2', p.every(v => v <= 2));
}
{
  S.tees[1] = 0; _rc = {}; _pc = {};            // Bear Dance White/Gold: Mark is a plus handicap
  const r = R(1), p = pipsCached('B', r);
  eq('plus handicap resolves to -1', ch('B', r), -1);
  eq('stroke given back on stroke index 18', p[r.idx.indexOf(18)], -1);
  S.scores[1]['B'][r.idx.indexOf(18)] = 4;
  eq('plus handicap adds a stroke to net',
     net(1, 'B', r.idx.indexOf(18)), 4 + 1);
}
reset();

// ---------------------------------------------------------------- cap and Stableford

section('Max net double bogey and Stableford');
reset();
{
  const r = R(6), h = 0, pips = pipsCached('B', r)[h];
  S.scores[6]['B'][h] = 12;
  eq('raw net is uncapped', rawNet(6, 'B', h), 12 - pips);
  eq('capped net is par + 2', net(6, 'B', h), r.pars[h] + 2);
  ok('isCapped flags it', isCapped(6, 'B', h));
}
reset();
{
  const r = R(3), h = 0, pips = pipsCached('A', r)[h], par = r.pars[h];
  const at = d => { S.scores[3]['A'][h] = par + pips + d; return stbl(3, 'A', h); };
  eq('eagle = 4', at(-2), 4);
  eq('birdie = 3', at(-1), 3);
  eq('par = 2', at(0), 2);
  eq('bogey = 1', at(1), 1);
  eq('double = 0', at(2), 0);
  eq('worse than double is still 0, never negative', at(5), 0);
}
reset();

section('Handicap Differential');
reset();
eq('differential is null before the round is complete', differential(1, 'A'), null);

for (const k of KEYS) for (let h = 0; h < 18; h++) S.scores[1][k][h] = R(1).pars[h] + pipsCached(k, R(1))[h];
eq('at net par, differential = (par + course handicap - rating) * 113 / slope', differential(1, 'A'), 16.9);
{
  const html = viewCard();
  ok('Scorecard shows a "Diff" column header', html.includes('>Diff<'));
  ok('Scorecard shows the computed differential value for a completed round', html.includes('>16.9<'));
}
reset();

{
  const r = R(3), h = 0, pips = pipsCached('A', r)[h], par = r.pars[h];
  for (const k of KEYS) for (let hh = 0; hh < 18; hh++) S.scores[3][k][hh] = R(3).pars[hh] + pipsCached(k, R(3))[hh];
  S.scores[3]['A'][h] = par + 2 + pips; // exactly at the net double bogey cap
  const atCap = differential(3, 'A');
  S.scores[3]['A'][h] = par + 2 + pips + 5; // blown up well past the cap
  eq('strokes beyond the net double bogey cap do not change the differential, same capping rule as net scoring elsewhere', differential(3, 'A'), atCap);
}
reset();

// ---------------------------------------------------------------- round formats

section('Round formats');
reset();

// every player plays to net par everywhere -> everything ties
for (let r = 1; r <= 6; r++)
  for (const k of KEYS)
    for (let h = 0; h < 18; h++) S.scores[r][k][h] = R(r).pars[h] + pipsCached(k, R(r))[h];

eq('all square: R1 pays 2 per segment per player', computeRound(1).pts, { A: 6, B: 6, C: 6, D: 6 });
eq('all square: R3 pays 2 per segment per player', computeRound(3).pts, { A: 6, B: 6, C: 6, D: 6 });
eq('all square: R5 pays 2 per segment per player', computeRound(5).pts, { A: 6, B: 6, C: 6, D: 6 });
eq('all square: R2 pays 2 per match', computeRound(2).pts, { A: 4, B: 4, C: 4, D: 4 });
eq('all square: R4 pays 2 per match', computeRound(4).pts, { A: 4, B: 4, C: 4, D: 4 });
eq('4-way tie in R6 splits the whole pool', computeRound(6).pts,
   { A: 3.75, B: 3.75, C: 3.75, D: 3.75 });
{
  const t = totals().t;
  eq('field points always sum to 119', KEYS.reduce((a, k) => a + t[k], 0), 119);
}

// team 1 wins hole 1 outright in round 1
S.scores[1]['A'][0] -= 1;
{
  const c = computeRound(1);
  eq('winning one hole takes front 9 and total 18', c.pts, { A: 10, B: 10, C: 2, D: 2 });
  eq('back 9 remains tied', c.matches[1].lead, 0);
}
reset();

section('Singles pairings rotate between nines');
{
  const names = computeRound(2).matches.map(m => m.name);
  ok('R2 front pairs P1vP1 and P2vP2',
     names[0].includes('Mike v Mark') && names[1].includes('Noah v Nate'), names.join(' | '));
  ok('R2 back pairs P1vP2 and P2vP1',
     names[2].includes('Mike v Nate') && names[3].includes('Noah v Mark'), names.join(' | '));
  const n4 = computeRound(4).matches.map(m => m.name);
  ok('R4 front pairs P1vP1 and P2vP2',
     n4[0].includes('Mike v Mark') && n4[1].includes('Nate v Noah'), n4.join(' | '));
  ok('R4 back pairs P1vP2 and P2vP1',
     n4[2].includes('Mike v Noah') && n4[3].includes('Nate v Mark'), n4.join(' | '));
}

section('Partial rounds pay nothing');
reset();
for (let h = 0; h < 8; h++) for (const k of KEYS) S.scores[3][k][h] = R(3).pars[h];
eq('8 holes in, no segment is complete', computeRound(3).pts, { A: 0, B: 0, C: 0, D: 0 });

section('Round 6 tie splitting');
reset();
for (const k of KEYS) for (let h = 0; h < 18; h++)
  S.scores[6][k][h] = R(6).pars[h] + pipsCached(k, R(6))[h];
S.scores[6]['A'][0] -= 1;
eq('one winner, three tied for 2nd', computeRound(6).pts,
   { A: 8, B: 7 / 3, C: 7 / 3, D: 7 / 3 });

section('Standings order');
{
  // reuses the state directly above: A leads alone, B/C/D tied for 2nd
  const st = standings();
  eq('the real leader still sorts first', st.arr[0].k, 'A');
  eq('the 3-way tie for 2nd lists alphabetically by name (Mark, Nate, Noah)',
     st.arr.slice(1).map(x => S.players[x.k].name), ['Mark', 'Nate', 'Noah']);
  eq('rankLabels: solo leader plus a 3-way tie for 2nd skips straight to "5"',
     rankLabels(st.arr), ['1', 'T2', 'T2', 'T2']);
}
reset();
{
  // nobody has any points yet -> all four tied at zero -> alphabetical throughout
  const st = standings();
  eq('all tied at zero lists alphabetically by name', st.arr.map(x => S.players[x.k].name),
     ['Mark', 'Mike', 'Nate', 'Noah']);
  eq('rankLabels: an unbroken 4-way tie is T1 all the way down', rankLabels(st.arr), ['T1', 'T1', 'T1', 'T1']);
}

section('rankLabels');
{
  const mk = pts => pts.map((p, i) => ({ k: KEYS[i], pts: p }));
  eq('no ties: plain sequential positions',
     rankLabels(mk([40, 30, 20, 10])), ['1', '2', '3', '4']);
  eq('tie at the top skips the next position to 3',
     rankLabels(mk([30, 30, 20, 10])), ['T1', 'T1', '3', '4']);
  eq('tie in the middle does not disturb 1st or last',
     rankLabels(mk([40, 25, 25, 10])), ['1', 'T2', 'T2', '4']);
  eq('tie at the bottom',
     rankLabels(mk([40, 30, 15, 15])), ['1', '2', 'T3', 'T3']);
  eq('two separate ties in the same board',
     rankLabels(mk([30, 30, 10, 10])), ['T1', 'T1', 'T3', 'T3']);
}

section('Player face images');
ok('every player key has a face image', KEYS.every(k => typeof FACES[k] === 'string'));
ok('every face image is a data URI', KEYS.every(k => FACES[k].startsWith('data:image/')));

section('Round confirmation receipts');
ok('every round 1-6 has a receipt image', ROUNDS.every(r => typeof RECEIPTS[r.n] === 'string'));
ok('every receipt is a data URI', ROUNDS.every(r => RECEIPTS[r.n].startsWith('data:image/')));
{
  S.tab = 'trip';
  ROUNDS.forEach(r => {
    const idx = SCHEDULE.findIndex(e => e.round === r.n);
    tripGo(idx);
    const html = viewTrip();
    ok('R' + r.n + ' (' + r.course + ') shows the receipt image directly on the page',
       html.includes('<img src="' + RECEIPTS[r.n] + '"'));
    ok('R' + r.n + ' has no clickable receipt link (the data: link never worked reliably)',
       !html.includes('href="' + RECEIPTS[r.n] + '"'));
    ok('R' + r.n + ' receipt image comes after the main stop card, before Full itinerary',
       html.indexOf('Confirmation #') < html.indexOf(RECEIPTS[r.n]) &&
       html.indexOf(RECEIPTS[r.n]) < html.indexOf('Full itinerary'));
  });

  // non-tee stops (arrival/hotel/departure) have no ev.round, so no receipt image at all
  const hotelIdx = SCHEDULE.findIndex(e => e.kind === 'hotel');
  tripGo(hotelIdx);
  ok('a non-tee stop shows no receipt image', !ROUNDS.some(r => viewTrip().includes(RECEIPTS[r.n])));

  ok('the old standalone "Round confirmations" table is gone', !viewTrip().includes('Round confirmations'));
  tripNow(); S.tab = 'stand';
}

section('Reality check (snark)');
reset();
{
  eq('holesScoredCount is 0 with no scores at all', holesScoredCount(), 0);
  eq('roundsLeftCount is 6 with no scores at all', roundsLeftCount(), 6);
  KEYS.forEach(k => eq('preseason bucket before any points are awarded: ' + k, winBucket(k), 'preseason'));
  ok('every player gets a snark line, and it is a non-empty string',
     KEYS.every(k => typeof snarkLine(k) === 'string' && snarkLine(k).length > 0));
  ok('every bucket has a decent-sized pool of lines to draw from (at least 6, for real variety)',
     Object.keys(SNARK).every(bucket => SNARK[bucket].length >= 6));
  ok('the spicy (R-rated) pool covers the same buckets with the same minimum variety',
     Object.keys(SNARK).every(bucket => SNARK_R[bucket] && SNARK_R[bucket].length >= 6));

  ok('spicy mode off by default', S.spicy === false);
  const mildLines = KEYS.map(snarkLine);
  S.spicy = true;
  const spicyLines = KEYS.map(snarkLine);
  ok('toggling spicy mode changes the commentary actually shown',
     mildLines.some((l, i) => l !== spicyLines[i]));
  S.spicy = false;

  toggleSpicy();
  ok('toggleSpicy flips S.spicy on for the editor', S.spicy === true);
  toggleSpicy();
  ok('toggleSpicy flips S.spicy back off', S.spicy === false);

  const html = viewStand();
  ok('Standings shows a "Reality check" card before the tournament is complete', html.includes('Reality check'));
}
reset();
{
  // A dominates every hole for 5 full rounds, D struggles every hole - by round 5 A's margin
  // over 2nd (32) exceeds what's left on the table (119 - 104 awarded = 15), so A should be
  // uncatchable and everyone else mathematically dead
  for (let r = 1; r <= 5; r++) for (let h = 0; h < 18; h++) {
    const par = R(r).pars[h];
    S.scores[r]['A'][h] = Math.max(1, par - 1);
    S.scores[r]['B'][h] = par;
    S.scores[r]['C'][h] = par + 1;
    S.scores[r]['D'][h] = par + 3;
  }
  const st = standings();
  eq('sanity: A leads after 5 dominant rounds', st.arr[0].k, 'A');
  eq('winBucket: the huge leader reads uncatchable', winBucket('A'), 'uncatchable');
  ok('winBucket: everyone else reads dead', ['B', 'C', 'D'].every(k => winBucket(k) === 'dead'));
  ok('capCount counts net-double-or-worse holes, and D (worst scores) has more than A (best)',
     capCount('D') > capCount('A'));
  eq('roundsLeftCount is 1 with 5 of 6 rounds complete', roundsLeftCount(), 1);

  const before = snarkLine('A');
  render(); render(); render();
  eq('snarkLine is stable across renders when nothing scoring-related changes', snarkLine('A'), before);

  const holesBefore = holesScoredCount();
  S.scores[6]['A'][0] = R(6).pars[0];
  ok('holesScoredCount advances by one when a single hole is entered', holesScoredCount() === holesBefore + 1);
}
reset();
{
  // a dead-even tie for the lead should read as "tied", not "uncatchable"/"sweating"
  for (let h = 0; h < 9; h++) {
    const par = R(1).pars[h];
    S.scores[1]['A'][h] = par; S.scores[1]['B'][h] = par;
    S.scores[1]['C'][h] = par + 2; S.scores[1]['D'][h] = par + 2;
  }
  const st = standings();
  ok('sanity: A and B are tied for the lead', st.arr[0].pts === st.arr[1].pts);
  eq('winBucket: a tied leader reads "tied", not uncatchable/sweating', winBucket(st.arr[0].k), 'tied');
}
reset();
{
  for (let r = 1; r <= 6; r++) for (const k of KEYS) for (let h = 0; h < 18; h++) {
    S.scores[r][k][h] = R(r).pars[h] + pipsCached(k, R(r))[h];
  }
  ok('tournament complete', roundsComplete());
  ok('Reality check card is hidden once the tournament is complete', !viewStand().includes('Reality check'));
}
reset();

section('Champion reveal');
reset();
ok('not complete with no scores at all', !roundsComplete());
{
  for (let h = 0; h < 18; h++) S.scores[1]['A'][h] = R(1).pars[h] + pipsCached('A', R(1))[h];
  ok('still not complete with one round only partly played', !roundsComplete());
}
reset();
ok('every player key has a champion image', KEYS.every(k => typeof HERO[k] === 'string'));
ok('every champion image is a data URI', KEYS.every(k => HERO[k].startsWith('data:image/')));
{
  // full tournament, everyone at net par except A wins one hole in round 6 -> clear outright leader
  for (let r = 1; r <= 6; r++)
    for (const k of KEYS)
      for (let h = 0; h < 18; h++)
        S.scores[r][k][h] = R(r).pars[h] + pipsCached(k, R(r))[h];
  ok('complete once every round has 18 holes for all four players', roundsComplete());
  S.scores[6]['A'][0] -= 1;
  eq('the outright points leader is the official winner', officialWinner(), 'A');
}
reset();
{
  // a perfect, unbreakable tie across every round should still resolve to exactly one player,
  // not throw — falls back to the stable alphabetical order from standings()
  for (let r = 1; r <= 6; r++)
    for (const k of KEYS)
      for (let h = 0; h < 18; h++)
        S.scores[r][k][h] = R(r).pars[h] + pipsCached(k, R(r))[h];
  ok('complete', roundsComplete());
  ok('an unbreakable tie still resolves to a single player key', KEYS.includes(officialWinner()));
}
reset();
ok('GROUP photo is a data URI', typeof GROUP === 'string' && GROUP.startsWith('data:image/'));
{
  // the main render-pass smoke test below always has every round complete, so it never actually
  // exercises the pre-tournament (group photo) branch of viewStand() — check it here explicitly
  S.tab = 'stand';
  let err = null;
  try { render(); } catch (e) { err = e; }
  ok('Standings renders the group photo before the tournament is complete, no error', err === null, err && err.message);
}
reset();

section('Leaderboard canvas (mid-tournament)');
reset();
ok('pointsAwarded is false with no scores at all', !pointsAwarded());
{
  S.scores[1]['A'][0] = R(1).pars[0] + pipsCached('A', R(1))[0];
  ok('pointsAwarded is still false after just a single hole', !pointsAwarded());
  ok('group photo still shows, not the canvas, with only one hole entered',
     !/<canvas id="lbcanvas"/.test(viewStand()) && /group-photo/.test(viewStand()));
}
reset();
{
  // all four players' front nine except one hole for one player - one hole short of paying out
  KEYS.forEach(k => { for (let h = 0; h < 9; h++) S.scores[1][k][h] = R(1).pars[h] + pipsCached(k, R(1))[h]; });
  S.scores[1]['D'][8] = null;
  ok('pointsAwarded is false one hole short of a complete front nine', !pointsAwarded());
}
reset();
{
  // round 1 front nine complete for all four players - this is the earliest point Nassau/singles
  // formats actually pay out, so the leaderboard should appear here
  KEYS.forEach(k => { for (let h = 0; h < 9; h++) S.scores[1][k][h] = R(1).pars[h] + pipsCached(k, R(1))[h]; });
  ok('pointsAwarded is true once a front nine is complete for all four players', pointsAwarded());
  ok('not complete with just a front nine played', !roundsComplete());

  const html = viewStand();
  ok('shows the leaderboard canvas mid-tournament', /<canvas id="lbcanvas"/.test(html));
  ok('does not show the group photo mid-tournament', !/group-photo/.test(html));
  ok('does not show the champion reveal mid-tournament', !/class="champion"/.test(html));

  S.tab = 'stand';
  let err = null;
  try { render(); } catch (e) { err = e; }
  ok('Standings renders mid-tournament with no error', err === null, err && err.message);
}
reset();
{
  const html = viewStand();
  ok('does not show the leaderboard canvas before the tournament starts', !/<canvas id="lbcanvas"/.test(html));
}
reset();

// ---------------------------------------------------------------- tee selection

section('Tee selection');
reset();
ok('tees are unlocked before any score', !hasScores(1));
S.round = 1; setTee(2);
eq('tee change is allowed', S.tees[1], 2);
eq('changing tee recomputes handicaps', KEYS.map(k => ch(k, R(1))), [17, 3, 8, 12]);
S.scores[1]['A'][3] = 5;
ok('a single score locks the round', hasScores(1));
setTee(0);
eq('locked tee does not change', S.tees[1], 2);
ok('the user is told why', /locked/i.test(global._lastAlert || ''), global._lastAlert);
reset();

section('setRound coerces its argument to a number');
// the Play tab's round chooser is a <select>, whose onchange always hands back a string
setRound('4');
ok('S.round is a real number, not the string the <select> passed', S.round === 4);
reset();

// ---------------------------------------------------------------- persistence

section('Backup codec');
reset();
let seed = 7;
for (let r = 1; r <= 6; r++) for (const k of KEYS) for (let h = 0; h < 18; h++) {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  S.scores[r][k][h] = 2 + (seed % 8);
}
S.players.C.index = 10.4; S.locked = true; S.tees[3] = 0; S.tees[6] = 2; _rc = {}; _pc = {};
{
  const code = encode(S);
  const back = decode(code);
  ok('code is one line and reasonably short', code.length < 600 && !/\s/.test(code), 'len ' + code.length);
  eq('scores survive', back.scores, S.scores);
  eq('indexes survive', KEYS.map(k => back.players[k].index), KEYS.map(k => S.players[k].index));
  eq('names survive', KEYS.map(k => back.players[k].name), KEYS.map(k => S.players[k].name));
  eq('lock flag survives', back.locked, S.locked);
  eq('tee selections survive', back.tees, S.tees);
  eq('re-encoding is stable', encode(back), code);

  const before = [1, 2, 3, 4, 5, 6].map(computeRound).map(c => c.pts);
  const live = S; S = back;
  eq('points identical after restore', [1, 2, 3, 4, 5, 6].map(computeRound).map(c => c.pts), before);
  S = live;

  ok('garbage is rejected', decode('hello world') === null);
  ok('truncated codes are rejected', decode('MHI2|a|1|L|111111|short') === null);

  const parts = code.split('|');
  const legacy = 'MHI1|' + parts.slice(1, 4).join('|') + '|' + parts[6];
  const lg = decode(legacy);
  ok('legacy MHI1 codes still load', !!lg);
  if (lg) {
    eq('legacy codes fall back to default tees', lg.tees, dfltTees());
    eq('legacy codes fall back to non-spicy', lg.spicy, false);
  }

  const legacy2 = 'MHI2|' + parts.slice(1, 5).join('|') + '|' + parts[6];
  const lg2 = decode(legacy2);
  ok('legacy MHI2 codes still load', !!lg2);
  if (lg2) {
    eq('legacy MHI2 codes keep their tee selections', lg2.tees, S.tees);
    eq('legacy MHI2 codes fall back to non-spicy', lg2.spicy, false);
  }

  S.spicy = true; _rc = {}; _pc = {};
  const spicyCode = encode(S);
  ok('spicy flag is carried in the code', spicyCode.split('|')[5] === 'S');
  const spicyBack = decode(spicyCode);
  eq('spicy flag survives the round trip', spicyBack.spicy, true);
  S.spicy = false; _rc = {}; _pc = {};
}

section('Storage fallback');
reset();
S.scores[2]['C'][5] = 6;
save();
ok('URL hash stays clean while localStorage is working', global.location.hash === '');
storageBroken = true;
mem = null;
save(); // triggers the reactive localStorage failure -> hash gets written as the fallback, right now
ok('state is mirrored into the URL hash once storage fails', global.location.hash.length > 100);
{
  const recovered = load();
  eq('recovers from the hash when localStorage throws', recovered.scores[2]['C'][5], 6);
}
storageBroken = false;
STORE.ok = true; // this section deliberately broke it; restore for later sections

section('load() self-heals a saved state missing tees');
{
  // simulates a real report: a browser with older/legacy state saved before `tees` existed,
  // or otherwise missing it, threw "S.tees is undefined" the moment setTee() tried to write to it
  const legacy = JSON.parse(localStorage.getItem('mhi_v1'));
  delete legacy.tees;
  localStorage.setItem('mhi_v1', JSON.stringify(legacy));
  const recovered = load();
  ok('tees is populated instead of missing', !!recovered.tees);
  eq('healed tees match the defaults', recovered.tees, dfltTees());
}
reset();

// ---------------------------------------------------------------- trip logistics

section('Trip logistics schedule');
{
  ok('SCHEDULE has 11 entries (arrival + 6 tee times + 3 hotels + departure)',
     SCHEDULE.length === 11, 'got ' + SCHEDULE.length);
  ok('dates are non-decreasing',
     SCHEDULE.every((e, i) => i === 0 || e.date >= SCHEDULE[i - 1].date));
  const rounds = SCHEDULE.filter(e => e.kind === 'tee').map(e => e.round);
  eq('every tee event covers rounds 1-6 exactly once, in order', rounds, [1, 2, 3, 4, 5, 6]);
  ok('only tee events and the arrival/departure flights ever carry a hard time',
     SCHEDULE.every(e => e.time === null || e.kind === 'tee' || e.kind === 'arrival' || e.kind === 'departure'));
  ok('hotel events sort to end-of-day (23:59) so they stay "next" until midnight',
     SCHEDULE.filter(e => e.kind === 'hotel').every(e => e.sortTime === '23:59'));
  ok('every non-arrival event has an address or is explicitly address-less DEN',
     SCHEDULE.every(e => e.address || e.venue.includes('Denver International Airport')));
  ok('every tee event has a non-empty confirmation number, and only tee events do',
     SCHEDULE.every(e => e.kind === 'tee' ? !!e.confirm : e.confirm === null));
}

section('tripAutoIdx / fmtCountdown / directions link');
{
  const before = new Date('2026-07-15T09:00:00').getTime();
  eq('before the trip, auto index is the first event', tripAutoIdx(before), 0);

  const midR1 = new Date('2026-08-01T16:00:00').getTime(); // after R1 tee time, before hotel
  eq('once a tee time passes, auto index advances to the next stop',
     tripAutoIdx(midR1), 2, SCHEDULE[tripAutoIdx(midR1)].venue);

  const afterAll = new Date('2026-08-05T00:00:00').getTime();
  eq('after the last event, auto index stays on the last one',
     tripAutoIdx(afterAll), SCHEDULE.length - 1);

  eq('fmtCountdown: just under a minute', fmtCountdown(45 * 1000), '0m');
  eq('fmtCountdown: a few hours', fmtCountdown(2 * 3600000 + 15 * 60000), '2h 15m');
  eq('fmtCountdown: multi-day, default omits minutes', fmtCountdown(3 * 86400000 + 4 * 3600000 + 22 * 60000), '3d 4h');
  eq('fmtCountdown: multi-day with showMin includes minutes', fmtCountdown(3 * 86400000 + 4 * 3600000 + 22 * 60000, true), '3d 4h 22m');
  eq('fmtCountdown: showMin has no effect once under a day', fmtCountdown(2 * 3600000 + 15 * 60000, true), '2h 15m');
  eq('fmtCountdown: past the deadline reads Now', fmtCountdown(-1000), 'Now');

  const addr = SCHEDULE.find(e => e.address && e.address.includes('&')) ||
               SCHEDULE.find(e => e.address);
  const encoded = encodeURIComponent(addr.address);
  ok('directions URL encodes the address without throwing',
     ('https://maps.apple.com/?daddr=' + encoded).startsWith('https://maps.apple.com/?daddr='));
}

section('Trip card: countdown wording and row ordering');
{
  S.tab = 'trip';

  // index 1 = round 1 tee time (has ev.time and an address, so all three rows are present)
  tripGo(1);
  const teeHtml = viewTrip();
  ok('tee event says "Event starts in", not "Tee time in"', teeHtml.includes('Event starts in'));
  ok('the old "Tee time in" wording is gone', !teeHtml.includes('Tee time in'));
  ok('the old "Boarding in" wording is gone', !teeHtml.includes('Boarding in'));
  ok('venue/kind line comes first, before Directions', teeHtml.indexOf('rb-tag') < teeHtml.indexOf('Directions'));
  ok('Directions comes second, before the countdown', teeHtml.indexOf('Directions') < teeHtml.indexOf('Event starts in'));

  // index 10 = departure flight - has a DEN address now, so it should get a Directions row too,
  // in the same rb-tag -> Directions -> countdown order as any other stop with an address
  tripGo(SCHEDULE.length - 1);
  const depHtml = viewTrip();
  ok('departure also says "Event starts in"', depHtml.includes('Event starts in'));
  ok('departure now has a Directions row back to the airport', depHtml.includes('Directions'));
  ok('departure Directions row still comes before its countdown',
     depHtml.indexOf('Directions') < depHtml.indexOf('Event starts in'));
  ok('departure venue/kind line still comes before its countdown',
     depHtml.indexOf('rb-tag') < depHtml.indexOf('Event starts in'));

  // arrival has no address on file (you land there, you don't drive to it) - confirms the
  // countdown still lands correctly with the Directions row absent
  const arrivalIdx = SCHEDULE.findIndex(e => e.kind === 'arrival');
  tripGo(arrivalIdx);
  const arrHtml = viewTrip();
  ok('arrival has no Directions row (no address on file)', !arrHtml.includes('Directions'));
  ok('arrival still shows a countdown after the venue/kind line',
     arrHtml.indexOf('rb-tag') < arrHtml.indexOf('Event starts in'));

  // a hotel stop has no ev.time by design, so no countdown line at all
  const hotelIdx = SCHEDULE.findIndex(e => e.kind === 'hotel');
  tripGo(hotelIdx);
  const hotelHtml = viewTrip();
  ok('a hotel stop (no ev.time) shows no countdown line', !hotelHtml.includes('Event starts in'));

  tripNow(); S.tab = 'stand';
}

section('Trip card: tee times show minutes even when multi-day out');
{
  S.tab = 'trip';
  const realNow = Date.now;
  try {
    // 3 days 4h 22m before round 1's tee time - a multi-day countdown, the case the plain
    // fmtCountdown(ms) call used to collapse down to "3d 4h" with no minutes
    const teeIdx = SCHEDULE.findIndex(e => e.kind === 'tee');
    const teeAt = evMillis(SCHEDULE[teeIdx]);
    Date.now = () => teeAt - (3 * 86400000 + 4 * 3600000 + 22 * 60000);
    tripGo(teeIdx);
    ok('a multi-day-out tee time includes minutes in its countdown', /\d+d \d+h \d+m/.test(viewTrip()));

    // same multi-day distance, but for the departure flight (not a tee event) - minutes should
    // stay hidden, matching every other non-tee kind
    const depIdx = SCHEDULE.length - 1;
    const depAt = evMillis(SCHEDULE[depIdx]);
    Date.now = () => depAt - (3 * 86400000 + 4 * 3600000 + 22 * 60000);
    tripGo(depIdx);
    const depHtml = viewTrip();
    ok('a multi-day-out departure still shows a days/hours countdown', /\d+d \d+h/.test(depHtml));
    ok('a multi-day-out departure omits minutes in its countdown', !/\d+d \d+h \d+m/.test(depHtml));
  } finally {
    Date.now = realNow;
    tripNow(); S.tab = 'stand';
  }
}

section('Trip itinerary table: short weekday, no calendar date');
{
  // isolate the itinerary table itself - the card above it legitimately still shows the full
  // "Sat, Aug 1" / "Tue, after round" style string for whichever stop is currently selected
  const full = viewTrip();
  const itin = full.slice(full.indexOf('Full itinerary'));

  const weekdays = ['Sat', 'Sun', 'Mon', 'Tue'];
  ok('every SCHEDULE day starts with a recognized weekday abbreviation',
     SCHEDULE.every(e => weekdays.includes(e.day.slice(0, 3))));
  ok('no entry\'s full weekday+date/qualifier string appears in the itinerary table',
     SCHEDULE.every(e => !itin.includes(esc(e.day))));
  ok('every short weekday abbreviation used by SCHEDULE appears in the itinerary table',
     [...new Set(SCHEDULE.map(e => e.day.slice(0, 3)))].every(w => itin.includes(w)));
  ok('the itinerary date column is widened past the default 68px .rk flex-basis',
     /class="rk" style="flex-basis:84px/.test(itin));
}

// ---------------------------------------------------------------- editor/viewer sync

section('editTokenFrom');
eq('no search string', editTokenFrom(undefined), null);
eq('empty search string', editTokenFrom(''), null);
eq('plain token', editTokenFrom('?edit=abc123'), 'abc123');
eq('token alongside another param', editTokenFrom('?foo=1&edit=abc123'), 'abc123');
eq('token before another param', editTokenFrom('?edit=abc123&foo=1'), 'abc123');
// decodeURIComponent is stubbed to identity in this harness (see stub section above), so this
// only proves the regex extracts the right substring around the encoded value, not real decoding
eq('URL-encoded token is extracted intact', editTokenFrom('?edit=' + encodeURIComponent('a b/c')), encodeURIComponent('a b/c'));
eq('no edit param present', editTokenFrom('?foo=1'), null);

section('applySynced');
{
  const cur = { players: DEF, scores: {}, locked: false, tees: dfltTees(), tab: 'card', round: 4, hole: 9, rules: false };
  const untouched = applySynced(null, cur);
  ok('null incoming is a no-op', untouched === cur && untouched.tab === 'card');

  const incoming = {
    players: { A: { name: 'X', index: 1 }, B: { name: 'Y', index: 2 }, C: { name: 'Z', index: 3 }, D: { name: 'W', index: 4 } },
    scores: { fake: true }, locked: true, tees: { 1: 2 }
  };
  const merged = applySynced(incoming, cur);
  eq('data fields are replaced', [merged.players, merged.scores, merged.locked, merged.tees],
     [incoming.players, incoming.scores, incoming.locked, incoming.tees]);
  eq('UI-position fields are left untouched', [merged.tab, merged.round, merged.hole, merged.rules],
     ['card', 4, 9, false]);
}

section('Setup tab is visible but locked down for viewers');
reset();
EDITOR = false;
try {
  ok('viewTabs still includes setup', /setup/.test(viewTabs()));
  S.tab = 'setup';
  render();
  eq('render does not redirect a viewer away from setup', S.tab, 'setup');
  var viewerHtml = viewSetup();
  ok('viewer sees handicap indexes', /Handicap indexes/.test(viewerHtml));
  ok('viewer sees course handicaps', /Course handicaps/.test(viewerHtml));
  ok('viewer sees rules in force', /Rules in force/.test(viewerHtml));
  ok('index inputs are disabled for a viewer', /<input type="number"[^>]*disabled/.test(viewerHtml));
  ok('viewer does not see the backup code section', !/Backup code/.test(viewerHtml));
  ok('viewer does not see the restore section', !/Restore from a code/.test(viewerHtml));
  ok('viewer does not see the erase-scores button', !/Erase all scores/.test(viewerHtml));
  ok('viewer does not see the lock/unlock button', !/Lock handicaps for the trip/.test(viewerHtml));
  ok('viewer does not see the spicy-mode toggle', !/Spicy mode/.test(viewerHtml));
  ok('viewer still sees the appearance/dark-mode card', /Appearance/.test(viewerHtml) && /Dark mode/.test(viewerHtml));

  const spicyBefore = S.spicy;
  toggleSpicy();
  eq('toggleSpicy is a no-op for a viewer', S.spicy, spicyBefore);
} finally {
  EDITOR = true;
  S.tab = 'stand';
}

section('Dark mode is a local, per-device preference');
{
  const startedDark = DARK;
  try {
    DARK = false;
    toggleDark();
    ok('toggleDark flips DARK on', DARK === true);
    eq('dark preference is persisted to its own localStorage key', localStorage.getItem('mhi_dark'), '1');
    toggleDark();
    ok('toggleDark flips DARK back off', DARK === false);
    eq('off is persisted too', localStorage.getItem('mhi_dark'), '0');

    ok('S carries no dark-mode field', !('dark' in S));
    ok('encode(S) does not embed dark mode', encode(S).indexOf('dark') === -1);
    const cur = { players: DEF, scores: {}, locked: false, tees: dfltTees(), tab: 'stand', round: 1, hole: 1, rules: false };
    const before = DARK;
    applySynced({ players: DEF, scores: {}, locked: true, tees: dfltTees() }, cur);
    eq('applySynced never touches DARK', DARK, before);
  } finally {
    DARK = startedDark;
    localStorage.setItem('mhi_dark', startedDark ? '1' : '0');
  }
}

// ---------------------------------------------------------------- render smoke test

section('Render pass');
reset();
seed = 11;
for (let r = 1; r <= 6; r++) for (const k of KEYS) for (let h = 0; h < 18; h++) {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  S.scores[r][k][h] = 2 + (seed % 8);
}
let rendered = 0, renderErr = null;
try {
  for (const tab of ['play', 'card', 'stand', 'setup']) {
    S.tab = tab;
    for (let r = 1; r <= 6; r++) {
      S.round = r;
      for (let t = 0; t < ROUNDS[r - 1].tees.length; t++) {
        S.tees[r] = t; _rc = {}; _pc = {};
        for (const open of [true, false]) { S.rules = open; render(); rendered++; }
      }
    }
  }
  S.tab = 'trip';
  for (const sel of [null, 0, SCHEDULE.length - 1]) { tripSel = sel; render(); rendered++; }
  tripSel = null;
} catch (e) { renderErr = e; }
ok('every tab renders for every round and tee, including trip', renderErr === null,
   renderErr && renderErr.message);
console.log('  ' + rendered + ' render combinations exercised');

section('Trip tab navigation actions');
reset();
S.tab = 'trip'; tripSel = null;
try {
  tripNext(); ok('tripNext sets an explicit index', tripSel !== null);
  tripPrev(); tripPrev(); eq('tripPrev clamps at 0', tripSel, 0);
  tripGo(SCHEDULE.length - 1); eq('tripGo jumps to a specific index', tripSel, SCHEDULE.length - 1);
  tripNext(); eq('tripNext clamps at the last index', tripSel, SCHEDULE.length - 1);
  tripNow(); ok('tripNow resets to auto-follow', tripSel === null);
} catch (e) { ok('trip actions run without error', false, e.message); }

section('Leaving and re-entering Trip snaps back to current/next');
reset();
S.tab = 'trip'; tripSel = null;
try {
  tripGo(SCHEDULE.length - 1);
  eq('manual scroll holds while staying on the tab', tripSel, SCHEDULE.length - 1);
  go('play');
  eq('leaving the tab does not itself touch tripSel', tripSel, SCHEDULE.length - 1);
  go('trip');
  ok('re-entering Trip from another tab resets to auto-follow', tripSel === null);

  tripGo(SCHEDULE.length - 1);
  go('trip');
  ok('go(\'trip\') while already on Trip leaves a manual scroll alone', tripSel === SCHEDULE.length - 1);
} catch (e) {
  ok('trip re-entry behavior runs without error', false, e.message);
} finally {
  tripSel = null; S.tab = 'stand';
}

section('Leaving and re-entering Play collapses the rules panel');
reset();
S.tab = 'play'; S.rules = true;
try {
  eq('rules starts open for this test', S.rules, true);
  go('card');
  eq('leaving the tab does not itself touch S.rules', S.rules, true);
  go('play');
  eq('re-entering Play from another tab collapses the rules panel', S.rules, false);

  toggleRules();
  eq('manual expand holds while staying on the tab', S.rules, true);
  go('play');
  eq('go(\'play\') while already on Play leaves a manual expand alone', S.rules, true);

  go('card'); go('play');
  eq('a later re-entry collapses it again', S.rules, false);
} catch (e) {
  ok('play rules-panel re-entry behavior runs without error', false, e.message);
} finally {
  S.rules = true; S.tab = 'stand';
}

// ---------------------------------------------------------------- summary

console.log('\n' + '-'.repeat(58));
if (fail) {
  console.log('\x1b[31m' + fail + ' FAILED\x1b[0m, ' + pass + ' passed\n');
  failures.forEach(f => console.log('  x ' + f));
  process.exit(1);
}
console.log('\x1b[32mall ' + pass + ' checks passed\x1b[0m');
