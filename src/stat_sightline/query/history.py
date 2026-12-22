"""Answers for the seasons the warehouse doesn't hold, off MLB's Stats API.

The warehouse keeps one season of pitches (the free tier fits no more), so a
question about 2025 or a career has nothing there to count — and counting it
anyway answers 0. MLB's own game logs carry the same totals under the same
player ids, with the date, opponent and park to filter on. What they don't
carry is the pitch: no exit velocity, no opposing pitcher.

A filter these feeds can't apply raises `CantAnswer`. The reader is told so;
the filter is never quietly dropped.
"""
from __future__ import annotations

from datetime import date

import requests

from src.stat_sightline.query.parse import Ask

BASE = "https://statsapi.mlb.com/api/v1"

CLUB_IDS = {
    "LAA": 108, "AZ": 109, "BAL": 110, "BOS": 111, "CHC": 112, "CIN": 113, "CLE": 114,
    "COL": 115, "DET": 116, "HOU": 117, "KC": 118, "LAD": 119, "WSH": 120, "NYM": 121,
    "ATH": 133, "PIT": 134, "SD": 135, "SEA": 136, "SF": 137, "STL": 138, "TB": 139,
    "TEX": 140, "TOR": 141, "MIN": 142, "PHI": 143, "ATL": 144, "CWS": 145, "MIA": 146,
    "NYY": 147, "MIL": 158,
}
CLUB_CODES = {v: k for k, v in CLUB_IDS.items()}

# Each stat as the box-score fields that add up to it.
FIELDS: dict[str, tuple[str, ...]] = {
    "home_run": ("homeRuns",), "hit": ("hits",), "double": ("doubles",),
    "triple": ("triples",), "strikeout": ("strikeOuts",), "walk": ("baseOnBalls",),
    "rbi": ("rbi",), "batting_average": ("hits",),
    "extra_base_hit": ("doubles", "triples", "homeRuns"),
}
LEADER_FIELDS = "stats,splits,stat,player,id,fullName,atBats," + ",".join(
    sorted({f for fs in FIELDS.values() for f in fs})
)


class CantAnswer(Exception):
    """These feeds can't answer this one; the message says why."""


def value(stat: str, line: dict) -> int:
    """One stat out of one MLB stat line."""
    if stat == "single":
        return line["hits"] - value("extra_base_hit", line)
    try:
        return sum(line[f] for f in FIELDS[stat])
    except KeyError as exc:
        raise CantAnswer("MLB doesn't keep that stat for pitchers") from exc


def _splits(path: str, **params) -> list[dict]:
    try:
        res = requests.get(f"{BASE}{path}", params=params, timeout=15)
        res.raise_for_status()
        stats = res.json().get("stats") or []
    except (requests.RequestException, ValueError) as exc:
        raise CantAnswer("MLB's records didn't respond — try again in a moment") from exc
    return stats[0]["splits"] if stats else []


def _group(role: str) -> str:
    return "hitting" if role == "batter" else "pitching"


def _by_situation(path: str, ask: Ask, role: str) -> dict[str, dict]:
    """Stat lines by situation: h/a (home, away), vl/vr (opposing hand)."""
    season = {} if ask.all_seasons else {"season": ask.season}
    rows = _splits(path, stats="careerStatSplits" if ask.all_seasons else "statSplits",
                   group=_group(role), gameType=ask.game_type, sitCodes="h,a,vl,vr", **season)
    out: dict[str, dict] = {}
    # A traded player has a row per club and one without a club: the total.
    for r in sorted(rows, key=lambda r: "team" not in r):
        out[r["split"]["code"]] = r["stat"]
    return out


def keep(ask: Ask, game: dict) -> bool:
    """Whether one game-log row passes the question's filters."""
    mine, theirs, home = game["team"]["id"], game["opponent"]["id"], game["isHome"]
    day = date.fromisoformat(game["date"])
    return not (
        (ask.date_from and day < ask.date_from)
        or (ask.date_to and day > ask.date_to)
        or (ask.opponent and theirs != CLUB_IDS[ask.opponent])
        or (ask.venue and (mine if home else theirs) != CLUB_IDS[ask.venue])
        or (ask.home_away and home != (ask.home_away == "home"))
    )


def _log_row(game: dict, count: int) -> dict:
    code = lambda t: CLUB_CODES.get(t["id"])  # noqa: E731
    home, won = game["isHome"], game.get("isWin")
    day = date.fromisoformat(game["date"])
    return {
        "date": day, "day_of_week": day.strftime("%a").upper(),
        "game_pk": game["game"]["gamePk"], "team": code(game["team"]),
        "opponent": code(game["opponent"]), "is_home": home,
        "venue_team": code(game["team"] if home else game["opponent"]),
        "result": None if won is None else "W" if won else "L",
        "detail": game["stat"].get("summary"), "count": count,
    }


def subject_totals(ask: Ask, role: str, subject: dict) -> tuple[dict, list[dict]]:
    """(totals, game log) for one player or club, shaped as run.py's queries are."""
    team = subject["kind"] == "team"
    ident = CLUB_IDS[subject["id"]] if team else subject["id"]
    path = f"/{'teams' if team else 'people'}/{ident}/stats"
    narrowed = ask.date_from or ask.date_to or ask.opponent or ask.venue
    totals = {"total": 0, "denom": 0, "home": 0, "road": 0, "vs_lhp": None, "vs_rhp": None,
              "games": 0, "first_date": None, "last_date": None}

    if ask.all_seasons or ask.vs_hand:
        if narrowed or (ask.vs_hand and ask.home_away):
            raise CantAnswer("that mix of filters needs pitch data, which is only loaded "
                             "for the latest season")
        if team and ask.all_seasons:
            raise CantAnswer("all-time totals are kept for players, not clubs — name a season")
        sits = _by_situation(path, ask, role)
        codes = (["vl" if ask.vs_hand == "L" else "vr"] if ask.vs_hand
                 else [ask.home_away[0]] if ask.home_away else ["h", "a"])
        lines = [sits[c] for c in codes if c in sits]
        amount = lambda c: value(ask.stat, sits[c]) if c in sits else 0  # noqa: E731
        totals |= {
            "total": sum(value(ask.stat, s) for s in lines),
            "denom": sum(s["atBats"] for s in lines),
            # Under one filter, the other pair of splits isn't known.
            "home": None if ask.vs_hand else amount("h") if "h" in codes else 0,
            "road": None if ask.vs_hand else amount("a") if "a" in codes else 0,
            "vs_lhp": None if ask.home_away else amount("vl") if codes != ["vr"] else 0,
            "vs_rhp": None if ask.home_away else amount("vr") if codes != ["vl"] else 0,
            "games": sum(s.get("gamesPlayed", 0) for s in lines),
        }
        return totals, []

    games = [g for g in _splits(path, stats="gameLog", season=ask.season,
                                group=_group(role), gameType=ask.game_type) if keep(ask, g)]
    log = []
    for g in games:
        n = value(ask.stat, g["stat"])
        totals["total"] += n
        totals["denom"] += g["stat"]["atBats"]
        totals["home" if g["isHome"] else "road"] += n
        if n:
            log.append(_log_row(g, n))
    totals["games"] = len(games)
    if games:
        totals["first_date"] = min(g["date"] for g in games)
        totals["last_date"] = max(g["date"] for g in games)
        if not narrowed and not ask.home_away:
            sits = _by_situation(path, ask, role)
            totals["vs_lhp"] = value(ask.stat, sits["vl"]) if "vl" in sits else 0
            totals["vs_rhp"] = value(ask.stat, sits["vr"]) if "vr" in sits else 0
    return totals, sorted(log, key=lambda r: r["date"], reverse=True)


def filtered(ask: Ask) -> bool:
    return bool(ask.date_from or ask.date_to or ask.opponent or ask.venue
                or ask.home_away or ask.vs_hand)


def leaders(ask: Ask, role: str) -> list[dict]:
    """Every player's season line -> [{id, name, total, denom}], unranked."""
    if ask.all_seasons:
        raise CantAnswer("all-time leaderboards aren't available here — name a season")
    if filtered(ask):
        raise CantAnswer("a filtered leaderboard needs pitch data, which is only loaded "
                         "for the latest season")
    # A rate is ranked among qualifiers, as the batting title is.
    pool = "QUALIFIED" if ask.stat == "batting_average" else "ALL"
    rows = _splits("/stats", stats="season", season=ask.season, group=_group(role),
                   gameType=ask.game_type, playerPool=pool, limit=3000, fields=LEADER_FIELDS)
    return [{"id": r["player"]["id"], "name": r["player"]["fullName"],
             "total": value(ask.stat, r["stat"]), "denom": r["stat"]["atBats"]} for r in rows]
