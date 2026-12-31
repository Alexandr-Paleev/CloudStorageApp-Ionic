from __future__ import annotations

from datetime import UTC, datetime
from urllib.parse import parse_qs, urlparse

import pytest

from search_evals import costs
from search_evals.backends import MissingKey
from search_evals.costs import (
    DAILY_LIMITS,
    FREE_NEURONS_A_DAY,
    MOST_NEURONS_PER_CALL,
    Call,
    at_claude_prices,
    at_the_limits,
    groups,
    percentile,
    report,
    spent_today,
)

NOW = datetime(2026, 11, 30, 12, 0, tzinfo=UTC)


def row(**fields: object) -> dict:
    base = {
        "at": "2026-11-30T09:00:00+00:00",
        "action": "ask",
        "surface": "app",
        "backend": "workers-ai",
        "outcome": "ok",
        "total_ms": 3000,
        "steps": {"embed": 40, "match": 60, "first_word": 900, "model": 2800},
        "neurons": 12.5,
        "input_tokens": 900,
        "output_tokens": 120,
    }
    return base | fields


def test_percentile_is_a_value_some_call_took() -> None:
    assert percentile([], 0.5) is None
    assert percentile([7], 0.95) == 7
    values = list(range(1, 101))
    assert (percentile(values, 0.5), percentile(values, 0.95)) == (50, 95)
    assert percentile([300, 100, 200], 0.5) == 200


def test_a_row_reads_as_postgrest_sends_it() -> None:
    call = Call.from_row(row(neurons="0.0054", steps=None, output_tokens=None))
    assert call.neurons == pytest.approx(0.0054)
    assert call.steps == {}
    assert call.output_tokens == 0
    assert call.at == datetime(2026, 11, 30, 9, 0, tzinfo=UTC)


def test_time_and_cost_are_of_the_calls_that_ended_ok() -> None:
    calls = [Call.from_row(row(total_ms=ms)) for ms in (1000, 2000, 3000)] + [
        Call.from_row(row(outcome="error", total_ms=30_000, neurons=0)),
        Call.from_row(row(outcome="budget", total_ms=5, neurons=0, steps={})),
    ]
    (group,) = groups(calls)
    assert group.outcomes() == {"ok": 3, "budget": 1, "error": 1}
    assert group.timing() == (2000, 3000)
    assert group.timing("first_word") == (900, 900)
    assert group.mean(lambda call: call.neurons) == pytest.approx(12.5)


def test_steps_read_in_the_order_a_call_takes_them() -> None:
    calls = [Call.from_row(row(action="index", steps={"pieces": 9, "read": 1, "describe": 5, "embed": 3, "zip": 2}))]
    assert groups(calls)[0].steps() == ["read", "describe", "embed", "pieces", "zip"]


def test_groups_are_one_per_action_and_surface_questions_first() -> None:
    calls = [
        Call.from_row(row(action="index")),
        Call.from_row(row(action="ask", surface="mcp")),
        Call.from_row(row(action="embed")),
        Call.from_row(row(action="ask")),
    ]
    assert [(g.action, g.surface) for g in groups(calls)] == [
        ("ask", "app"),
        ("ask", "mcp"),
        ("embed", "app"),
        ("index", "app"),
    ]


def test_today_is_the_utc_day_workers_ai_counts() -> None:
    calls = [
        Call.from_row(row(at="2026-11-29T23:59:00+00:00", neurons=100)),
        Call.from_row(row(at="2026-11-30T00:00:00+00:00", neurons=10)),
        Call.from_row(row(at="2026-11-30T11:00:00+00:00", neurons=2.5)),
    ]
    assert spent_today(calls, NOW) == pytest.approx(12.5)


def test_claude_prices_are_per_million_tokens() -> None:
    assert at_claude_prices(1_000_000, 0) == pytest.approx(4)
    assert at_claude_prices(0, 1_000_000) == pytest.approx(20)


def test_report_says_what_one_question_costs() -> None:
    text = report([Call.from_row(row()), Call.from_row(row(outcome="empty", neurons=0.01))], 7, NOW)
    assert "ask (app): 2 calls — empty 1, ok 1" in text
    assert "one call: 12.50 neurons, 900 tokens in, 120 out" in text
    assert "= 800 a day in the free 10,000" in text
    assert "first_word" in text
    assert "Today (UTC): 12.5 neurons, 0.1% of the free 10,000." in text


def test_report_of_no_calls_says_so() -> None:
    assert report([], 7, NOW) == "No AI calls recorded in the last 7 day(s)."


def test_calls_are_read_a_page_at_a_time_with_the_service_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co/")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service-key")
    monkeypatch.setattr(costs, "PAGE", 2)
    pages = [[row(), row()], [row()]]
    asked: list[tuple[str, dict[str, str]]] = []

    def get(url: str, headers: dict[str, str]) -> list[dict]:
        asked.append((url, headers))
        return pages[len(asked) - 1]

    calls = costs.fetch_calls(datetime(2026, 11, 23, tzinfo=UTC), get)

    assert len(calls) == 3
    first, second = (urlparse(url) for url, _ in asked)
    assert first.path == "/rest/v1/ai_calls"
    query = parse_qs(first.query)
    assert query["at"] == ["gte.2026-11-23T00:00:00+00:00"]
    assert (query["limit"], query["offset"]) == (["2"], ["0"])
    assert parse_qs(second.query)["offset"] == ["2"]
    assert asked[0][1]["apikey"] == "service-key"


def test_calls_need_the_service_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    with pytest.raises(MissingKey):
        costs.fetch_calls(NOW, lambda url, headers: [])


def test_the_days_asked_for_reach_back_to_midnight_at_least(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[datetime] = []
    monkeypatch.setattr(costs, "fetch_calls", lambda since, get: seen.append(since) or [])
    costs.run(0, NOW)
    assert seen == [datetime(2026, 11, 30, tzinfo=UTC)]


def test_the_limits_are_the_apps() -> None:
    assert DAILY_LIMITS["ask"] == {"perAccount": 20, "total": 80, "variable": "AI_ASK_DAILY_LIMIT"}


def test_the_limits_fit_the_free_day_with_room_for_the_evals() -> None:
    """Every call the app allows in a day, each at the most one was measured to
    cost on the free path, inside Workers AI's free neurons, with a thousand
    left for the evals, which spend from the same day. With 300 descriptions
    and 100 questions a day the limits allowed 39,750: almost four free days."""
    day = sum(limit["total"] * MOST_NEURONS_PER_CALL[action] for action, limit in DAILY_LIMITS.items())
    assert day <= FREE_NEURONS_A_DAY - 1_000


def test_the_report_says_what_runs_out_first_at_the_apps_limits() -> None:
    calls = [
        Call.from_row(row(action="ask", surface="app", neurons=80)),
        Call.from_row(row(action="ask", surface="mcp", neurons=70)),
        Call.from_row(row(action="ask", outcome="error", neurons=0)),
        Call.from_row(row(action="embed", neurons=0.004, steps={"embed": 170})),
    ]
    lines = at_the_limits(calls)
    # 80 questions of 75 neurons: the app's 80 come before the free 133.
    assert "  ask       80 a day, 20 an account; 6,000 neurons; alone, the app's limit runs out first" in lines
    assert "  index     15 a day, 15 an account; not measured" in lines
    assert lines[-1] == "  together 6,020 neurons, 60% of the free 10,000: inside the free neurons, without index"


def test_the_free_neurons_can_run_out_first() -> None:
    calls = [Call.from_row(row(action="ask", neurons=150)), Call.from_row(row(action="index", neurons=20))]
    lines = at_the_limits(calls)
    assert "  ask       80 a day, 20 an account; 12,000 neurons; alone, the free neurons run out first" in lines
    assert lines[-1].endswith("the free neurons run out before the app's limits")
