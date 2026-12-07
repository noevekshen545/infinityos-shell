"""ZIM adapter for the vendored Education module."""
from __future__ import annotations

from .. import zim as shell_zim
from .books_compat import _plain


def zim_get_entry(file_value, path):
    result = shell_zim.entry(file_value, path)
    if not isinstance(result, dict):
        return {"content": str(result or "")}
    if result.get("error"):
        return result
    content = result.get("content") or ""
    mimetype = str(result.get("mimetype") or "")
    if "html" in mimetype or "<" in content:
        content = _plain(content)
    return {
        "content": content,
        "title": result.get("title") or path,
        "path": result.get("path") or path,
        "mimetype": mimetype,
    }
