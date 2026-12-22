"""Offline tests for the natural-language query layer (no DB, no network).

Only the pure half is exercised here: parse.py in full, plus the formatting
helpers run.py keeps out of SQL. The SQL itself is covered by hitting the
endpoint against a loaded warehouse.
"""

from __future__ import annotations

from datetime import date

import pytest

from src.stat_sightline.query import history as H
from src.stat_sightline.query import parse as P
from src.stat_sightline.query import run as R


def test_parse_demo_suite():
    """The phrasings the parser ships against, asserted in one place."""
    P.demo()


def test_stadium_beats_team_for_location():
    a = P.parse("how many home runs did ohtani hit in dodger stadium this year")
    assert (a.stat, a.venue, a.opponent, a.subjects) == ("home_run", "LAD", None, ["ohtani"])


def test_at_a_club_is_their_park_vs_a_club_is_the_opponent():
    assert P.parse("judge hr at the giants").venue == "SF"
    assert P.parse("judge hr vs the giants").opponent == "SF"


def test_role_cue_overrides_the_default():
    a = P.parse("home runs allowed by tarik skubal")
    assert a.role == "pitcher" and a.stat == "home_run"
    assert P.parse("skubal strikeouts").role is None  # inferred from workload


def test_time_windows():
    # Relative windows stay symbolic here — run.py anchors them to the newest
    # game on record, so a 2024 warehouse doesn't answer "last 30 days" empty.
    a = P.parse("soto rbi last 30 days", today=date(2026, 7, 31))
    assert a.last_days == 30 and a.date_from is None and a.stat == "rbi"
    assert P.parse("soto doubles in june 2024").month == 6
    assert P.parse("soto hits in 2023").season == 2023
    assert P.parse("soto hits").all_seasons is False


def test_unsupported_stats_are_named_not_guessed():
    for q in ("betts stolen bases", "skubal era", "judge runs scored"):
        assert P.STATS[P.parse(q).stat]["unsupported"]


def test_missing_stat_falls_back_and_says_so():
    a = P.parse("aaron judge")
    assert a.stat == "home_run" and a.notes


def test_name_folding_and_display():
    assert R.display_name("Maldonado, Martín") == "Martín Maldonado"
    assert R._fold("Martín Maldonado") == "martin maldonado"
    assert R.display_name(None) == "Unknown"


@pytest.mark.parametrize(
    "stat,expected",
    [("home_run", "1,234"), ("batting_average", ".311")],
)
def test_headline_formatting(stat, expected):
    total, denom = (1234, 1) if stat == "home_run" else (311, 1000)
    assert R._fmt(stat, total, denom)[1] == expected


def test_batting_average_denominator_excludes_walks():
    num, den = R._value_exprs("batting_average")
    assert ":non_ab" in den and ":events" in num
    assert "walk" in R.NON_AB_EVENTS and "hit_by_pitch" in R.NON_AB_EVENTS


def test_ordinals():
    assert [R._ordinal(n) for n in (1, 2, 3, 4, 11, 12, 13, 21)] == [
        "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st"
    ]


@pytest.fixture
def roster(monkeypatch):
    rows = R._index([
        {"player_id": i, "full_name": name, "bat_n": bat, "pit_n": pit}
        for i, (name, bat, pit) in enumerate([
            ("Ohtani, Shohei", 2590, 1421), ("Smith, Will", 1363, 0),
            ("Smith, Cade", 0, 1425), ("Smith, Josh", 1031, 0),
            ("Contreras, William", 2400, 0), ("Contreras, Willson", 2000, 0),
            ("De La Cruz, Elly", 2700, 0), ("De La Cruz, Bryan", 300, 0),
            ("Witt Jr., Bobby", 2800, 0), ("Judge, Aaron", 1275, 0),
            ("Acuña Jr., Ronald", 2000, 0),
        ])
    ])
    monkeypatch.setattr(R, "_roster", lambda: rows)


@pytest.mark.parametrize("typed,name", [
    ("ohtani", "Shohei Ohtani"), ("ohtanni", "Shohei Ohtani"),
    ("shoehi ohtani", "Shohei Ohtani"), ("willson contreras", "Willson Contreras"),
    ("witt", "Bobby Witt Jr."), ("acuna", "Ronald Acuña Jr."),
])
def test_a_name_is_guessed_from_what_was_typed(roster, typed, name):
    # Compared folded and without the suffix, however the name is stored.
    got = R.resolve_subject(typed)["display"]
    assert set(got.replace("Jr.", "").split()) == set(name.replace("Jr.", "").split())


def test_a_shared_surname_offers_the_others(roster):
    assert R.resolve_subject("smith", "batter")["others"] == ["Josh Smith", "Cade Smith"]
    assert R.resolve_subject("smith", "pitcher")["display"] == "Cade Smith"
    assert R.resolve_subject("will smith")["others"] == []


def test_words_around_a_name_are_reported_not_fatal(roster):
    s = R.resolve_subject("ohtani leadoff")
    assert (s["display"], s["ignored"]) == ("Shohei Ohtani", "leadoff")
    assert R.resolve_subject("xqzzy") is None


def test_reask_swaps_only_the_name():
    assert R.reask("de la cruz triples in july", "de la cruz", "Bryan De La Cruz") \
        == "Bryan De La Cruz triples in july"
    assert R.reask("Judge's homers", "judge", "Aaron Judge") == "Aaron Judge's homers"


# ── seasons the warehouse doesn't hold ──────────────────────────────────

def _game(day, home, opp, hr, ab=4, team=137):
    line = {"homeRuns": hr, "hits": hr + 1, "doubles": 1, "triples": 0, "strikeOuts": 1,
            "baseOnBalls": 0, "atBats": ab, "summary": ""}
    return {"date": day, "isHome": home, "isWin": True, "team": {"id": team},
            "opponent": {"id": opp}, "game": {"gamePk": 1}, "stat": line}


@pytest.fixture
def mlb(monkeypatch):
    games = [_game("2025-04-01", True, 119, 1), _game("2025-07-04", False, 119, 2),
             _game("2025-07-09", False, 115, 0)]
    # A traded player: a row per club, then the total without one.
    splits = [{"split": {"code": c}, "stat": {**games[0]["stat"], "homeRuns": n}, **t}
              for c in ("vl", "vr", "h", "a") for n, t in ((9, {}), (4, {"team": {"id": 1}}))]
    monkeypatch.setattr(H, "_splits", lambda path, **kw:
                        games if kw["stats"] == "gameLog" else splits)


@pytest.mark.parametrize("filters,total", [
    ({}, 3), ({"opponent": "LAD"}, 3), ({"opponent": "COL"}, 0), ({"venue": "LAD"}, 2),
    ({"venue": "SF"}, 1), ({"home_away": "away"}, 2),
    ({"date_from": date(2025, 7, 1), "date_to": date(2025, 7, 31)}, 2),
    ({"vs_hand": "L"}, 9),
])
def test_history_applies_the_filters(mlb, filters, total):
    ask = P.Ask(raw="", season=2025, **filters)
    totals, _ = H.subject_totals(ask, "pitcher", {"kind": "player", "id": 1})
    assert totals["total"] == total


def test_history_refuses_what_it_cannot_filter(mlb):
    for bad in ({"vs_hand": "L", "opponent": "LAD"}, {"all_seasons": True, "venue": "SF"}):
        with pytest.raises(H.CantAnswer):
            H.subject_totals(P.Ask(raw="", season=2025, **bad), "batter",
                             {"kind": "player", "id": 1})
    with pytest.raises(H.CantAnswer):
        H.value("rbi", {"homeRuns": 1})
    assert H.value("single", _game("2025-04-01", True, 119, 1)["stat"]) == 0
