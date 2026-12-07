"""Vendored InfinitySearch Education module for InfinityOS.

Layout:
  legacy_module.py  - original education_module.py (imports adapted only)
  legacy_vector.py  - original education_vector.py (imports/Qdrant adapted)
  compat.py         - logger, swallow.note, data root and profile seeding
  llm_compat.py     - llama.cpp (shell.agent) adapter
  books_compat.py   - Books collection / EPUB / FB2 / PDF / DOCX adapter
  zim_compat.py     - ZIM adapter
  qdrant_compat.py  - Qdrant + llama.cpp embedding adapter
  routes.py         - original /api/education/* route table for ThreadingHTTPServer
"""
from . import routes


def handle_get(handler, path, query):
    return routes.handle_get(handler, path, query)


def handle_post(handler, path):
    return routes.handle_post(handler, path)


def handle_delete(handler, path):
    return routes.handle_delete(handler, path)
