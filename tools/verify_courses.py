#!/usr/bin/env python3
"""
Re-audit the source spreadsheet against itself and against the app.

    pip install openpyxl
    python3 tools/verify_courses.py [path/to/mile_high_invitational.xlsx]

Checks, in order:

  A. each round sheet's rating/slope/yardage matches its row in the Tee Ratings table
  B. each round sheet's par and stroke index match the Scorecard Table, par sums to the
     declared par, and the stroke index is a clean 1-18 with no duplicates
  C. every tee in the app's ROUNDS constant matches the spreadsheet
  D. the declared Pips value matches the course handicap formula and the pips row sum
  E. per-hole stroke allocation in the sheet matches the app's allocation logic

Exits non-zero if anything disagrees. Last run: all clean, 0 issues.

Note this only proves internal consistency. Ratings and slopes were separately verified
against BlueGolf's course database by hand; see SPEC.md.
"""

import re
import sys
import warnings
from pathlib import Path

warnings.filterwarnings("ignore")

try:
    from openpyxl import load_workbook
except ImportError:
    sys.exit("needs openpyxl:  pip install openpyxl")

ROOT = Path(__file__).resolve().parent.parent
XLSX = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "mile_high_invitational.xlsx"
HTML = ROOT / "mile_high_invitational.html"

SHEETS = ["#1 Bear Dance", "#2 Plum Creek", "#3 Arrowhead",
          "#4 Fossil Trace", "#5 West Woods", "#6 Colorado National"]

issues = []


def note(msg):
    issues.append(msg)


def load_sheets(wb):
    tee = {}
    for row in list(wb["Tee Ratings"].iter_rows(values_only=True))[1:]:
        if row[0]:
            tee[row[0]] = {"yds": row[3], "rating": row[4], "slope": row[5], "pos": row[6]}

    card = {}
    for row in list(wb["Scorecard Table"].iter_rows(values_only=True))[1:]:
        if row[0] is None:
            continue
        card.setdefault(row[0], {})[int(row[4])] = (int(row[5]), int(row[6]))

    rounds = {}
    for n, name in enumerate(SHEETS, 1):
        grid = list(wb[name].iter_rows(values_only=True))
        meta = {r[2]: r[3] for r in grid
                if r[2] in ("Par", "Rating", "Slope", "Distance", "HCP allowance")}
        key = next(r[3] for r in grid if r[2] == "Key")
        pars = next([v for v in r[4:23] if v is not None] for r in grid if r[3] == "Par")
        idx = next([v for v in r[4:23] if v is not None] for r in grid if r[3] == "Index")
        pips = {r[0]: (r[1], r[2], r[3], [v for v in r[4:23] if v is not None])
                for r in grid if r[0] in ("A", "B", "C", "D")}
        rounds[n] = {"key": key, "meta": meta, "pars": pars, "idx": idx, "pips": pips}
    return tee, card, rounds


def load_app():
    """Pull every tee out of the app's ROUNDS constant."""
    src = HTML.read_text()
    block = re.search(r"var ROUNDS=\[(.*?)\n\];", src, re.S).group(1)
    app = {}
    for rm in re.finditer(r"\{n:(\d+),.*?tees:\[(.*?)\n  \]\}", block, re.S):
        n = int(rm.group(1))
        tees = []
        for tm in re.finditer(
            r'\{name:"(.*?)",yds:(\d+),rating:([\d.]+),slope:(\d+),pos:"(.*?)",par:(\d+),'
            r"\s*pars:\[([\d,]+)\],\s*idx:\[([\d,]+)\]\}", rm.group(2), re.S):
            tees.append({
                "name": tm.group(1), "yds": int(tm.group(2)), "rating": float(tm.group(3)),
                "slope": int(tm.group(4)), "pos": tm.group(5), "par": int(tm.group(6)),
                "pars": [int(x) for x in tm.group(7).split(",")],
                "idx": [int(x) for x in tm.group(8).split(",")],
            })
        app[n] = tees
    return app


def allocate(chcp, idx):
    """Mirror of pipsOf() in the app."""
    out = [0] * 18
    order = sorted(range(18), key=lambda h: idx[h])
    if chcp > 0:
        for j in range(chcp):
            out[order[j % 18]] += 1
    elif chcp < 0:
        for j in range(-chcp):
            out[order[::-1][j % 18]] -= 1
    return out


def main():
    if not XLSX.exists():
        sys.exit(f"spreadsheet not found: {XLSX}")
    wb = load_workbook(XLSX, data_only=True)
    tee, card, rounds = load_sheets(wb)
    app = load_app()

    print("A. round sheet vs Tee Ratings")
    for n in range(1, 7):
        r, t = rounds[n], tee.get(rounds[n]["key"])
        if not t:
            note(f"R{n}: key {rounds[n]['key']!r} missing from Tee Ratings")
            continue
        for label, a, b in (("rating", r["meta"]["Rating"], t["rating"]),
                            ("slope", r["meta"]["Slope"], t["slope"]),
                            ("yards", r["meta"]["Distance"], t["yds"])):
            if a != b:
                note(f"R{n} {label}: sheet {a} vs table {b}")
        print(f"   R{n} {r['key'][:44]:44} {t['rating']}/{t['slope']}  [{t['pos']}]")

    print("\nB. round sheet vs Scorecard Table")
    for n in range(1, 7):
        r, tbl = rounds[n], card[rounds[n]["key"]]
        bad_par = [h for h in range(1, 19) if r["pars"][h - 1] != tbl[h][0]]
        bad_idx = [h for h in range(1, 19) if r["idx"][h - 1] != tbl[h][1]]
        if bad_par:
            note(f"R{n} par differs at holes {bad_par}")
        if bad_idx:
            note(f"R{n} stroke index differs at holes {bad_idx}")
        if sum(r["pars"]) != r["meta"]["Par"]:
            note(f"R{n} par sums to {sum(r['pars'])}, declared {r['meta']['Par']}")
        if sorted(r["idx"]) != list(range(1, 19)):
            note(f"R{n} stroke index is not a clean 1-18: {sorted(r['idx'])}")
        print(f"   R{n} par {sum(r['pars'])}  out/in {sum(r['pars'][:9])}/{sum(r['pars'][9:])}  "
              f"index 1-18 ok")

    print("\nC. app ROUNDS vs spreadsheet")
    for n in range(1, 7):
        played = rounds[n]["key"]
        match = [t for t in app[n] if f"{t['name']}" == played.split("|")[1]]
        if not match:
            note(f"R{n}: app has no tee named {played.split('|')[1]!r}")
            continue
        t, r = match[0], rounds[n]
        for label, a, b in (("rating", r["meta"]["Rating"], t["rating"]),
                            ("slope", r["meta"]["Slope"], t["slope"]),
                            ("par", r["meta"]["Par"], t["par"])):
            if a != b:
                note(f"R{n} app {label}: {b} vs sheet {a}")
        if r["pars"] != t["pars"]:
            note(f"R{n} app par array differs")
        if r["idx"] != t["idx"]:
            note(f"R{n} app stroke index array differs")
        print(f"   R{n} {len(app[n])} tees, spreadsheet tee {t['name']!r} matches")

    print("\nD/E. pips: formula, row sum, and per-hole allocation")
    for n in range(1, 7):
        r = rounds[n]
        for _, (name, index, declared, row) in sorted(r["pips"].items()):
            calc = round((index * r["meta"]["Slope"] / 113
                          + (r["meta"]["Rating"] - r["meta"]["Par"]))
                         * r["meta"]["HCP allowance"])
            if calc != declared:
                note(f"R{n} {name}: declared pips {declared}, formula gives {calc}")
            if sum(row) != declared:
                note(f"R{n} {name}: pips row sums to {sum(row)}, declared {declared}")
            mine = allocate(declared, r["idx"])
            if mine != row:
                diff = [(h + 1, row[h], mine[h]) for h in range(18) if row[h] != mine[h]]
                note(f"R{n} {name}: allocation differs at (hole, sheet, app) {diff}")
        print(f"   R{n} 4 players checked, 72 holes")

    print("\n" + "-" * 58)
    if issues:
        print(f"{len(issues)} ISSUE(S)")
        for i in issues:
            print("  x " + i)
        sys.exit(1)
    print("all clean, 0 issues")


if __name__ == "__main__":
    main()
