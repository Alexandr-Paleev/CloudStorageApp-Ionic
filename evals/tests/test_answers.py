from __future__ import annotations

import json

from search_evals.answers import Answer, AnswerCache


def test_the_first_sample_is_written_as_before_there_were_more(tmp_path) -> None:
    # A line from before samples: no `sample` field, read as the first.
    old = {"id": "a01", "message_hash": "h", "pieces": ["d01#001"], "answer": "950 [1]."}
    path = tmp_path / "answers-m.jsonl"
    path.write_text(json.dumps(old, ensure_ascii=False) + "\n", encoding="utf-8")

    cache = AnswerCache("m", root=tmp_path)
    assert cache.get("a01", "h") == Answer(**old, sample=0)
    assert cache.get("a01", "h", 1) is None
    assert cache.get("a01", "other") is None  # a changed message is asked again

    cache.put(Answer(id="a01", message_hash="h", pieces=["d01#002"], answer="950 [1].", sample=1))
    cache.save()
    first, second = path.read_text(encoding="utf-8").splitlines()
    assert json.loads(first) == old  # unchanged, still without the field
    assert json.loads(second)["sample"] == 1
    assert len(AnswerCache("m", root=tmp_path)) == 2


def test_samples_of_a_question_are_kept_apart_and_in_order(tmp_path) -> None:
    cache = AnswerCache("m", root=tmp_path)
    for sample in (2, 0, 1):
        cache.put(Answer(id="a01", message_hash="h", pieces=[], answer=f"take {sample}", sample=sample))
    cache.put(Answer(id="a00", message_hash="h", pieces=[], answer="first"))
    cache.save()
    rows = [json.loads(line) for line in cache.path.read_text(encoding="utf-8").splitlines()]
    assert [(r["id"], r.get("sample", 0)) for r in rows] == [("a00", 0), ("a01", 0), ("a01", 1), ("a01", 2)]
    assert AnswerCache("m", root=tmp_path).get("a01", "h", 2).answer == "take 2"
