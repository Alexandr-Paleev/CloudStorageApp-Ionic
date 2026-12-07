"""What the app's AI calls cost and how long they took, from `ai_calls` (026).

Every call of production is a row there: the action, the surface, the backend,
the milliseconds of each step, the neurons and tokens its provider reported,
and how it ended. This reads the rows of the last days and says, per action:
how long a person waited (p50 and p95, per step), what one call costs in
neurons, and what share of Workers AI's free 10,000 a day production spent
today.

It reads with the service-role key, which may only SELECT this table, and the
rows hold no account, question or file name. Keys come from the environment.
From the repository root:
`uv run --project evals --env-file .env search-evals costs --days 7`.

What it cannot see: what the evals spend from the same 10,000. They run on the
same account and are not recorded here; Cloudflare's own analytics would show
them, and the AI token is not allowed to read those.
"""

from __future__ import annotations

import json
import math
import os
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from .backends import MissingKey
from .contract import REPO

# Workers AI, https://developers.cloudflare.com/workers-ai/platform/pricing/
# (read 29.11.2026): 10,000 neurons a day free, then $0.011 per 1,000.
FREE_NEURONS_A_DAY = 10_000
DOLLARS_PER_NEURON = 0.011 / 1_000
# Claude Opus 5.5, the paid path's model for answers and descriptions,
# https://platform.claude.com/docs/en/about-claude/pricing (read 29.11.2026).
CLAUDE_INPUT_PER_TOKEN = 4 / 1_000_000
CLAUDE_OUTPUT_PER_TOKEN = 20 / 1_000_000

# The app's daily limits on AI calls (libs/server/src/ai-budget.ts, held to
# this file by its test): {"ask": {"perAccount": 20, "total": 80,
# "variable": "AI_ASK_DAILY_LIMIT"}, ...}; and the most one call of each was
# measured to cost on the free path, in neurons: {"index": 118, ...}.
_BUDGET = json.loads(
    (REPO / "libs" / "server" / "src" / "ai-budget.eval-contract.json").read_text(encoding="utf-8")
)
DAILY_LIMITS: dict[str, dict] = _BUDGET["dailyLimits"]
MOST_NEURONS_PER_CALL: dict[str, float] = _BUDGET["mostNeuronsPerCall"]

PAGE = 1_000
COLUMNS = "at,action,surface,backend,outcome,total_ms,steps,neurons,input_tokens,output_tokens"
# The order a call takes its steps in, so a table reads as the call ran.
STEP_ORDER = ("read", "describe", "embed", "match", "alike", "first_word", "model", "pieces")
TIMEOUT_S = 30


@dataclass(frozen=True)
class Call:
    at: datetime
    action: str
    surface: str
    backend: str
    outcome: str
    total_ms: int
    steps: dict[str, int] = field(default_factory=dict)
    neurons: float = 0.0
    input_tokens: int = 0
    output_tokens: int = 0

    @staticmethod
    def from_row(row: dict) -> Call:
        return Call(
            at=datetime.fromisoformat(row["at"]),
            action=row["action"],
            surface=row["surface"],
            backend=row["backend"],
            outcome=row["outcome"],
            total_ms=int(row["total_ms"]),
            steps={name: int(value) for name, value in (row.get("steps") or {}).items()},
            # PostgREST sends a NUMERIC as a number or, past a double's
            # precision, as a string.
            neurons=float(row.get("neurons") or 0),
            input_tokens=int(row.get("input_tokens") or 0),
            output_tokens=int(row.get("output_tokens") or 0),
        )


Get = Callable[[str, dict[str, str]], list[dict]]


def _get(url: str, headers: dict[str, str]) -> list[dict]:
    request = urllib.request.Request(url, headers=headers, method="GET")
    with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:
        return json.loads(response.read())


def fetch_calls(since: datetime, get: Get = _get) -> list[Call]:
    """Every call since `since`, a page at a time: PostgREST caps a response."""
    base = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not base or not key:
        raise MissingKey("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed")
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Accept": "application/json"}
    calls: list[Call] = []
    while True:
        query = urllib.parse.urlencode(
            {
                "select": COLUMNS,
                "at": f"gte.{since.isoformat()}",
                "order": "id",
                "limit": PAGE,
                "offset": len(calls),
            }
        )
        rows = get(f"{base.rstrip('/')}/rest/v1/ai_calls?{query}", headers)
        calls.extend(Call.from_row(row) for row in rows)
        if len(rows) < PAGE:
            return calls


def percentile(values: Iterable[float], share: float) -> float | None:
    """The nearest-rank percentile: a value some call really took, not a blend."""
    ordered = sorted(values)
    if not ordered:
        return None
    return ordered[max(0, math.ceil(share * len(ordered)) - 1)]


@dataclass(frozen=True)
class Group:
    """The calls of one action on one surface."""

    action: str
    surface: str
    calls: list[Call]

    @property
    def answered(self) -> list[Call]:
        """What a person waited for and got: the calls that ended `ok`."""
        return [call for call in self.calls if call.outcome == "ok"]

    def outcomes(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        for call in self.calls:
            counts[call.outcome] = counts.get(call.outcome, 0) + 1
        return dict(sorted(counts.items(), key=lambda item: (-item[1], item[0])))

    def steps(self) -> list[str]:
        seen = {name for call in self.answered for name in call.steps}
        return [name for name in STEP_ORDER if name in seen] + sorted(seen - set(STEP_ORDER))

    def timing(self, step: str | None = None) -> tuple[float | None, float | None]:
        """p50 and p95 of the whole call, or of one step where it was taken."""
        values = [
            call.total_ms if step is None else call.steps[step]
            for call in self.answered
            if step is None or step in call.steps
        ]
        return percentile(values, 0.5), percentile(values, 0.95)

    def mean(self, value: Callable[[Call], float]) -> float:
        answered = self.answered
        return sum(value(call) for call in answered) / len(answered) if answered else 0.0


def groups(calls: Iterable[Call]) -> list[Group]:
    by_key: dict[tuple[str, str], list[Call]] = {}
    for call in calls:
        by_key.setdefault((call.action, call.surface), []).append(call)
    order = {"ask": 0, "embed": 1, "index": 2}
    return [
        Group(action, surface, by_key[(action, surface)])
        for action, surface in sorted(by_key, key=lambda key: (order.get(key[0], 9), key[0], key[1]))
    ]


def spent_today(calls: Iterable[Call], now: datetime) -> float:
    """Neurons production spent since midnight UTC, the day Workers AI counts."""
    midnight = now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    return sum(call.neurons for call in calls if call.at >= midnight)


def at_claude_prices(input_tokens: float, output_tokens: float) -> float:
    """What the same tokens would cost on Claude Opus 5.5. Rough: the two
    tokenizers count a text differently."""
    return input_tokens * CLAUDE_INPUT_PER_TOKEN + output_tokens * CLAUDE_OUTPUT_PER_TOKEN


def neurons_per_call(calls: Iterable[Call]) -> dict[str, float]:
    """The mean neurons of a call that ended ok, per action, every surface
    together: the app counts its daily limit per action."""
    by_action: dict[str, list[float]] = {}
    for call in calls:
        if call.outcome == "ok":
            by_action.setdefault(call.action, []).append(call.neurons)
    return {action: sum(values) / len(values) for action, values in by_action.items()}


def at_the_limits(calls: Iterable[Call]) -> list[str]:
    """What a day costs with every action at the app's limit, and which runs
    out first: the free neurons or the app's limits. The calls a day the free
    neurons allow, alone, said nothing of the app's own limits (2,791,768
    searches a day, of which the app allows 5,000)."""
    per_call = neurons_per_call(calls)
    lines = ["At the app's daily limits (the code's; a deployment can lower or raise the total by its variable):"]
    spent = 0.0
    unmeasured = []
    for action, limit in DAILY_LIMITS.items():
        total = limit["total"]
        if action not in per_call:
            unmeasured.append(action)
            lines.append(f"  {action:<6}{total:>6,} a day, {limit['perAccount']:,} an account; not measured")
            continue
        neurons = per_call[action]
        spent += total * neurons
        free = FREE_NEURONS_A_DAY / neurons if neurons else math.inf
        first = "the app's limit runs" if total <= free else "the free neurons run"
        lines.append(
            f"  {action:<6}{total:>6,} a day, {limit['perAccount']:,} an account;"
            f" {total * neurons:,.0f} neurons; alone, {first} out first"
        )
    share = spent / FREE_NEURONS_A_DAY
    verdict = (
        "the free neurons run out before the app's limits"
        if share > 1
        else "inside the free neurons" + (f", without {', '.join(unmeasured)}" if unmeasured else "")
    )
    lines.append(f"  together {spent:,.0f} neurons, {share:.0%} of the free {FREE_NEURONS_A_DAY:,}: {verdict}")
    return lines


def _ms(value: float | None) -> str:
    return "—" if value is None else f"{value:,.0f}"


def report(calls: list[Call], days: int, now: datetime) -> str:
    if not calls:
        return f"No AI calls recorded in the last {days} day(s)."
    lines = [f"{len(calls)} AI calls in the last {days} day(s), p50 / p95 in ms of the calls that ended ok", ""]
    for group in groups(calls):
        outcomes = ", ".join(f"{name} {count}" for name, count in group.outcomes().items())
        lines.append(f"{group.action} ({group.surface}): {len(group.calls)} calls — {outcomes}")
        if not group.answered:
            lines.append("")
            continue
        p50, p95 = group.timing()
        lines.append(f"  {'total':<12}{_ms(p50):>8} / {_ms(p95)}")
        for step in group.steps():
            p50, p95 = group.timing(step)
            lines.append(f"  {step:<12}{_ms(p50):>8} / {_ms(p95)}")
        neurons = group.mean(lambda call: call.neurons)
        tokens_in = group.mean(lambda call: call.input_tokens)
        tokens_out = group.mean(lambda call: call.output_tokens)
        lines.append(f"  one call: {neurons:,.2f} neurons, {tokens_in:,.0f} tokens in, {tokens_out:,.0f} out")
        if neurons:
            lines.append(
                f"    = {FREE_NEURONS_A_DAY / neurons:,.0f} a day in the free 10,000;"
                f" ${neurons * DOLLARS_PER_NEURON:.6f} past them;"
                f" ~${at_claude_prices(tokens_in, tokens_out):.4f} as tokens of Claude Opus 5.5"
            )
        lines.append("")
    lines.extend(at_the_limits(calls))
    lines.append("")
    today = spent_today(calls, now)
    lines.append(
        f"Today (UTC): {today:,.1f} neurons, {today / FREE_NEURONS_A_DAY:.1%} of the free {FREE_NEURONS_A_DAY:,}."
        " The evals spend from the same 10,000 and are not in this count."
    )
    return "\n".join(lines)


def run(days: int, now: datetime | None = None, get: Get = _get) -> str:
    now = now or datetime.now(UTC)
    since = min(now - timedelta(days=days), now.replace(hour=0, minute=0, second=0, microsecond=0))
    return report(fetch_calls(since, get), days, now)
