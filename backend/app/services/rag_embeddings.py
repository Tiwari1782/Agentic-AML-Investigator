"""Free local ONNX embeddings & cross-encoder reranker via fastembed (no paid APIs)."""

import logging
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger("ledgersentinel.rag.embeddings")

DEFAULT_EMBEDDING_MODEL = "BAAI/bge-small-en-v1.5"
DEFAULT_RERANKER_MODEL = "Xenova/ms-marco-MiniLM-L-6-v2"

_embedder: Any = None
_embedder_name: str | None = None
_reranker: Any = None
_reranker_failed = False


def get_embedding_model_name() -> str:
    return get_settings().embedding_model.strip() or DEFAULT_EMBEDDING_MODEL


def _get_embedder():
    global _embedder, _embedder_name
    model_name = get_embedding_model_name()
    if _embedder is None or _embedder_name != model_name:
        from fastembed import TextEmbedding

        _embedder = TextEmbedding(model_name=model_name)
        _embedder_name = model_name
    return _embedder


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []
    model = _get_embedder()
    return [vec.tolist() for vec in model.embed(texts)]


def embed_query(query: str) -> list[float]:
    return embed_texts([query])[0]


def vector_literal(vec: list[float]) -> str:
    return "[" + ",".join(f"{x:.6f}" for x in vec) + "]"


def rerank_candidates(query: str, texts: list[str]) -> list[float] | None:
    """Score (query, doc) pairs with a free local ONNX cross-encoder reranker.

    Returns None if the reranker model is unavailable offline (caller falls back to RRF).
    """
    global _reranker, _reranker_failed
    if not texts or _reranker_failed:
        return None
    try:
        if _reranker is None:
            from fastembed.rerank.cross_encoder import TextCrossEncoder

            _reranker = TextCrossEncoder(model_name=DEFAULT_RERANKER_MODEL)
        scores = list(_reranker.rerank(query, texts))
        return [float(s) for s in scores]
    except Exception as exc:
        logger.warning("Local reranker unavailable, falling back to RRF scores: %s", exc)
        _reranker_failed = True
        return None
