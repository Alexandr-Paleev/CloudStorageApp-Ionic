"""Files alike (migration 029, evals/README.md "Files alike").

A file is alike another when the mean of its pieces' vectors is at least the
model's floor in the contract. On the cached vectors of the seventeen files,
the floor must take the two pairs that are one document twice, two versions of
a CV and two months of one bill, and leave every other pair out, on both
models the app embeds with. A floor moved without these files moving fails
here.
"""

from __future__ import annotations

import itertools

import numpy as np
import pytest

from search_evals.contract import CHUNK_SIZE, SIMILAR_FILES_FLOORS
from search_evals.documents import load_documents
from search_evals.retrieval import pieces
from search_evals.vectors import VectorCache

# The CVs (2026, 2022) and the electricity bills (March, February).
ONE_DOCUMENT_TWICE = {frozenset({"d16", "d17"}), frozenset({"d02", "d03"})}


def _alike(model: str) -> dict[frozenset[str], float]:
    """Every pair of files, by the cosine of their pieces' means, as 029 measures it."""
    cache = VectorCache(model)
    by_file: dict[str, list[np.ndarray]] = {}
    for piece in pieces(load_documents(), CHUNK_SIZE):
        vector = cache.get(piece.input, "document")
        assert vector is not None, f"{model}: no vector for {piece.id}"
        by_file.setdefault(piece.doc, []).append(np.asarray(vector))
    # The plain mean, as pgvector's avg and meanVector (libs/core/src/ai.ts).
    means = {doc: np.mean(vectors, axis=0) for doc, vectors in by_file.items()}
    return {
        frozenset({a, b}): float(means[a] @ means[b] / np.linalg.norm(means[a]) / np.linalg.norm(means[b]))
        for a, b in itertools.combinations(sorted(means), 2)
    }


@pytest.mark.parametrize("model", sorted(SIMILAR_FILES_FLOORS))
def test_the_floor_takes_one_document_twice_and_nothing_else(model: str) -> None:
    floor = SIMILAR_FILES_FLOORS[model]
    alike = _alike(model)
    above = {pair for pair, similarity in alike.items() if similarity >= floor}
    assert above == ONE_DOCUMENT_TWICE
    # With room on both sides: no pair within 0.05 of the floor.
    assert all(abs(similarity - floor) >= 0.05 for similarity in alike.values())
