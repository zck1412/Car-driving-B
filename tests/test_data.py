"""Verify local web app data integrity: 600 questions JSON + 318 local PNG images."""
from __future__ import annotations

import io
import json
import re
import sys
from collections import Counter
from pathlib import Path
from PIL import Image

PROJECT_ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = PROJECT_ROOT / "web"
JSON_PATH = WEB_DIR / "data" / "questions.json"

EXPECTED_IMAGE_IDS = {36, 37} | set(range(227, 232)) | set(range(286, 291)) | set(range(295, 301)) | set(range(301, 601))
EXPECTED_CHAPTER_COUNTS = {1: 180, 2: 25, 3: 58, 4: 37, 5: 185, 6: 115}


def run_checks() -> None:
    if hasattr(sys.stdout, "buffer"):
        sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")

    assert JSON_PATH.exists(), f"Missing {JSON_PATH}"
    records = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    assert len(records) == 600, f"Expected 600 questions, got {len(records)}"

    ids = [r["id"] for r in records]
    assert ids == list(range(1, 601)), "Question IDs are not sequential 1..600"

    ch_counts = Counter(r["chapterId"] for r in records)
    assert dict(ch_counts) == EXPECTED_CHAPTER_COUNTS, f"Chapter count mismatch: {dict(ch_counts)}"

    img_ids = set()
    for r in records:
        qid = r["id"]
        assert r["question"].strip(), f"Empty question {qid}"
        assert "CHƯƠNG" not in r["question"], f"Chapter header leaked into Q{qid}"
        assert 2 <= len(r["options"]) <= 4, f"Bad options count on Q{qid}: {len(r['options'])}"
        assert 1 <= r["correct"] <= len(r["options"]), f"Bad correct answer on Q{qid}: {r['correct']}"
        assert r["timeLimit"] == (60 if qid >= 486 else 45), f"Bad timeLimit on Q{qid}"

        for opt in r["options"]:
            assert opt.strip(), f"Empty option on Q{qid}"
            assert not re.search(r"(?:^|\s)[1-4]\.\s", opt), f"Merged option number on Q{qid}: {opt}"

        if r["image"]:
            img_ids.add(qid)
            img_path = WEB_DIR / r["image"]
            assert img_path.exists(), f"Missing image file for Q{qid}: {img_path}"
            with Image.open(img_path) as im:
                im.verify()

    assert img_ids == EXPECTED_IMAGE_IDS, (
        f"Image set mismatch: missing={sorted(EXPECTED_IMAGE_IDS - img_ids)}, "
        f"extra={sorted(img_ids - EXPECTED_IMAGE_IDS)}"
    )

    for rel in ("index.html", "styles.css", "app.js"):
        assert (WEB_DIR / rel).exists(), f"Missing web/{rel}"

    print(
        f"DATA INTEGRITY PASSED: {len(records)} questions across 6 chapters, "
        f"{len(img_ids)} local PNG images verified."
    )


if __name__ == "__main__":
    run_checks()
