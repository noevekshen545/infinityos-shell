"""Qdrant + embeddings adapter for the vendored Education module.

InfinityOS already owns a local Qdrant service and a llama.cpp embedding model
(``shell.knowledge``).  Education's vector UI used InfinitySearch's
``qdrant_module`` for the same two jobs; this adapter maps them onto the OS
backend and keeps the original on-disk index as a fallback.
"""
from __future__ import annotations

import re
import uuid

from .. import knowledge


def get_embed_model():
    try:
        return knowledge.embed_info().get("model") or "llama.cpp embeddings"
    except Exception:
        return "llama.cpp embeddings"


def get_embed_dim():
    return int(knowledge.VECTOR_SIZE)


def get_last_embed_error():
    try:
        return str(knowledge.embed_info().get("last_error") or "")
    except Exception:
        return ""


def embed_texts(texts, op_label=""):
    # InfinitySearch passed op_label for progress; the OS embedder reports its
    # own progress through /api/knowledge, so no extra work is needed here.
    return knowledge.embed_texts(list(texts or []), kind="passage")


def embed_query(query):
    text = str(query or "").strip()
    if not text:
        return []
    try:
        vectors = knowledge.embed_texts([text], kind="query")
        return vectors[0] if vectors else []
    except Exception:
        return []


def available():
    try:
        return bool(knowledge.available())
    except Exception:
        return False


def ensure_running(timeout=15):
    try:
        return bool(knowledge.ensure_running(timeout=timeout))
    except Exception:
        return False


def collection_for(profile_id, scope):
    """InfinityOS has one knowledge base; scope selects its Qdrant collection."""
    return knowledge._collection(scope)


def _course_collection(course_id):
    safe = re.sub(r"[^A-Za-z0-9_-]+", "_", str(course_id or "")).strip("_")
    return "infinityos_edu_" + (safe[:40] or "course")


def index_course(course_id, chunks):
    """Mirror a course's local vector index into Qdrant.

    ``chunks`` are the original dictionaries with ``v`` (normalized vectors).
    Returns the collection name.  Raises on a real Qdrant failure so the
    caller can keep the local index as a fallback.
    """
    if not ensure_running(20):
        raise RuntimeError("Qdrant недоступен (qdrant.service не запустился)")
    name = _course_collection(course_id)
    dim = get_embed_dim()
    try:
        knowledge._q("DELETE", "/collections/%s" % name, timeout=30)
    except Exception:
        pass
    knowledge._q("PUT", "/collections/%s" % name, {
        "vectors": {"size": dim, "distance": "Cosine"},
    }, timeout=30)
    points = []
    for index, chunk in enumerate(chunks or []):
        vector = chunk.get("v") or []
        if len(vector) != dim:
            continue
        points.append({
            "id": str(uuid.uuid5(uuid.NAMESPACE_URL,
                                 "infinityos:education:%s:%s" % (course_id, index))),
            "vector": vector,
            "payload": {
                "source": chunk.get("source") or "",
                "kind": chunk.get("kind") or "",
                "text": chunk.get("text") or "",
                "course_id": str(course_id),
                "chunk": index,
            },
        })
    for start in range(0, len(points), 64):
        knowledge._q("PUT", "/collections/%s/points?wait=true" % name,
                     {"points": points[start:start + 64]}, timeout=90)
    return name


def search_course(course_id, vector, limit=8):
    name = _course_collection(course_id)
    try:
        data = knowledge._q("POST", "/collections/%s/points/search" % name, {
            "vector": vector,
            "limit": max(1, int(limit)),
            "with_payload": True,
        }, timeout=30)
    except Exception as exc:
        if "doesn't exist" in str(exc).lower() or "not found" in str(exc).lower():
            return []
        raise
    rows = []
    for point in data.get("result") or []:
        payload = point.get("payload") or {}
        rows.append({
            "source": payload.get("source") or "",
            "kind": payload.get("kind") or "",
            "text": payload.get("text") or "",
            "score": round(float(point.get("score") or 0) * 100, 1),
        })
    return rows


def delete_course(course_id):
    try:
        knowledge._q("DELETE", "/collections/%s" % _course_collection(course_id),
                     timeout=30)
        return True
    except Exception:
        return False


def retrieve_context(query, collection, limit=6, max_chars=4500):
    """Text snippets from a Qdrant collection for ``use_vector`` course creation."""
    text = str(query or "").strip()
    if not text:
        return ""
    vector = embed_query(text)
    if not vector:
        return ""
    try:
        data = knowledge._q("POST", "/collections/%s/points/search" % collection, {
            "vector": vector,
            "limit": max(1, int(limit)),
            "with_payload": True,
            "score_threshold": 0.15,
        }, timeout=20)
    except Exception:
        return ""
    parts = []
    used = 0
    for point in data.get("result") or []:
        payload = point.get("payload") or {}
        body = str(payload.get("text") or "").strip()
        if not body:
            continue
        title = str(payload.get("title") or payload.get("source") or "").strip()
        piece = ("[%s] %s" % (title, body)) if title else body
        if used + len(piece) > max_chars:
            piece = piece[:max(0, max_chars - used)]
        if not piece:
            break
        parts.append(piece)
        used += len(piece) + 5
        if used >= max_chars:
            break
    return "\n\n---\n".join(parts)
