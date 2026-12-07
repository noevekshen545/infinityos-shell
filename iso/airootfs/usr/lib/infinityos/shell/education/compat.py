"""Compatibility helpers for the vendored InfinitySearch Education module.

The original Education code is copied verbatim (except for import lines) and
talks to a small set of InfinitySearch globals: ``server.logger``,
``swallow.note`` and the education data directory.  This module provides those
pieces for InfinityOS.
"""
from __future__ import annotations

import logging
import shutil
from pathlib import Path

from .. import core

logger = logging.getLogger("infinity.education")

SEED_DIR = Path(__file__).resolve().parent / "seed" / "profiles"


def _seed_profiles(root: Path) -> None:
    """Copy bundled profile banks on first run (never overwrite user data)."""
    target = root / "profiles"
    target.mkdir(parents=True, exist_ok=True)
    if not SEED_DIR.is_dir():
        return
    for source in SEED_DIR.glob("*.json"):
        destination = target / source.name
        if destination.exists():
            continue
        try:
            shutil.copyfile(source, destination)
        except OSError as exc:  # pragma: no cover - read-only media
            logger.warning("education: cannot seed %s: %s", source.name, exc)


def data_root() -> Path:
    """Writable Education data root inside the InfinityOS data directory."""
    root = Path(core.DATA_DIR) / "education"
    try:
        root.mkdir(parents=True, exist_ok=True)
        _seed_profiles(root)
    except OSError as exc:  # pragma: no cover - defensive
        logger.warning("education: cannot prepare %s: %s", root, exc)
    return root


def note(label: str, error: BaseException | None = None) -> None:
    """Replacement for InfinitySearch's ``swallow.note`` diagnostic helper."""
    if error is None:
        logger.debug("%s", label)
    else:
        logger.warning("%s: %s", label, error)
