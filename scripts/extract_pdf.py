"""Extract all 600 questions, verbatim options, underlined answers, and images from the 2025 CSGT PDF."""
from __future__ import annotations

import io
import json
import re
from pathlib import Path
from typing import Any

import pymupdf
from PIL import Image, ImageChops

PDF_PATH = Path(r"C:\Users\Admin\Downloads\600-cau-hoi-thi-ly-thuyet-lai-xe_hoclaixehcm.vn.pdf")
PROJECT_ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = PROJECT_ROOT / "web"
OUT_JSON = WEB_DIR / "data" / "questions.json"
OUT_IMAGES = WEB_DIR / "images"

CHAPTERS = [
    (1, 180, 1, "Quy định chung và quy tắc giao thông đường bộ"),
    (181, 205, 2, "Văn hóa giao thông, đạo đức người lái xe, kỹ năng phòng cháy, chữa cháy và cứu hộ, cứu nạn"),
    (206, 263, 3, "Kỹ thuật lái xe"),
    (264, 300, 4, "Cấu tạo và sửa chữa"),
    (301, 485, 5, "Báo hiệu đường bộ"),
    (486, 600, 6, "Giải thế sa hình và kỹ năng xử lý tình huống giao thông"),
]

CHAPTER_WRAP_LINES = {
    "GIAO THÔNG ĐƯỜNG BỘ",
    "NĂNG PHÒNG CHÁY, CHỮA CHÁY VÀ CỨU HỘ, CỨU NẠN",
    "TÌNH HUỐNG GIAO THÔNG",
}


def get_chapter(qid: int) -> tuple[int, str]:
    for start, end, cid, name in CHAPTERS:
        if start <= qid <= end:
            return cid, name
    raise ValueError(f"Question ID out of range: {qid}")


def clean_join(lines: list[str]) -> str:
    """Join wrapped PDF lines preserving exact wording without introducing double spaces."""
    parts = [ln.strip() for ln in lines if ln.strip()]
    joined = " ".join(parts)
    # Fix PDF soft-wrap word split on Câu 3 option 2 ('đường b' + 'ộ') if encountered
    joined = re.sub(r"\bđường b ộ\b", "đường bộ", joined)
    return re.sub(r" {2,}", " ", joined).strip()


def trim_whitespace(img: Image.Image, pad: int = 8) -> Image.Image:
    """Trim pure-white outer borders while keeping a small clean margin."""
    bg = Image.new("RGB", img.size, (255, 255, 255))
    diff = ImageChops.difference(img.convert("RGB"), bg)
    bbox = diff.getbbox()
    if not bbox:
        return img
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(img.width, bbox[2] + pad)
    y1 = min(img.height, bbox[3] + pad)
    return img.crop((x0, y0, x1, y1))


def save_question_image(doc: pymupdf.Document, qid: int, img_events: list[dict[str, Any]], caption_events: list[dict[str, Any]]) -> str:
    OUT_IMAGES.mkdir(parents=True, exist_ok=True)
    out_path = OUT_IMAGES / f"cau_{qid}.png"

    if len(img_events) == 1 and not caption_events:
        ev = img_events[0]
        page = doc[ev["pno"]]
        ex0, ey0, ex1, ey1 = ev["bbox"]
        best_xref = None
        best_dist = 1e9
        for info in page.get_image_info(xrefs=True):
            ix0, iy0, ix1, iy1 = info["bbox"]
            dist = abs(ix0 - ex0) + abs(iy0 - ey0) + abs(ix1 - ex1) + abs(iy1 - ey1)
            if dist < best_dist:
                best_dist = dist
                best_xref = info["xref"]
        if best_xref is not None and best_dist < 5.0:
            raw = doc.extract_image(best_xref)
            with Image.open(io.BytesIO(raw["image"])) as im:
                rgb = im.convert("RGB")
                rgb.save(out_path, format="PNG", optimize=True)
            return f"images/cau_{qid}.png"

    # Multi-image or caption-annotated figure (e.g. Câu 362): render exact PDF region at 3x DPI
    pno = img_events[0]["pno"]
    page = doc[pno]
    boxes = [ev["bbox"] for ev in img_events] + [ev["bbox"] for ev in caption_events]
    rect = pymupdf.Rect(
        min(b[0] for b in boxes) - 4,
        min(b[1] for b in boxes) - 2,
        max(b[2] for b in boxes) + 4,
        max(b[3] for b in boxes) + 2,
    )
    pix = page.get_pixmap(matrix=pymupdf.Matrix(3.0, 3.0), clip=rect, alpha=False)
    with Image.open(io.BytesIO(pix.tobytes("png"))) as im:
        trimmed = trim_whitespace(im, pad=8)
        trimmed.save(out_path, format="PNG", optimize=True)
    return f"images/cau_{qid}.png"


def extract_line_segments(line_dict: dict[str, Any], underlines: list[pymupdf.Rect]) -> list[tuple[str, bool]]:
    """Split a text line into option segments if multiple options appear on one line, and detect underline per segment."""
    spans = line_dict["spans"]
    full_txt = "".join(s["text"] for s in spans)
    stripped = full_txt.strip()

    # Check if multiple options sit on the same line (separated by >= 2 spaces)
    matches = list(re.finditer(r"(?:^|\s{2,})([1-4]\.\s)", stripped))
    if len(matches) <= 1:
        lx0, ly0, lx1, ly1 = line_dict["bbox"]
        is_ul = any(
            abs(ur.y0 - ly1) <= 5.0 and (min(ur.x1, lx1) - max(ur.x0, lx0)) >= 8.0
            for ur in underlines
        )
        return [(stripped, is_ul)]

    # Build character-level x coordinates from spans to compute exact segment x-bounds
    # Fallback: use proportional/span mapping via words or raw char positions
    segments: list[tuple[str, bool]] = []
    # Map stripped indices to x-range using spans
    char_boxes: list[tuple[str, float, float]] = []
    for s in spans:
        stxt = s["text"]
        if not stxt:
            continue
        sx0, _, sx1, _ = s["bbox"]
        n = len(stxt)
        w = (sx1 - sx0) / max(1, n)
        for ci, ch in enumerate(stxt):
            char_boxes.append((ch, sx0 + ci * w, sx0 + (ci + 1) * w))

    # Align stripped text start inside full_txt
    lead = len(full_txt) - len(full_txt.lstrip())
    ly1 = line_dict["bbox"][3]

    starts = [m.start(1) for m in matches]
    for idx, st in enumerate(starts):
        en = starts[idx + 1] if idx + 1 < len(starts) else len(stripped)
        seg_text = stripped[st:en].strip()
        # Approximate x0, x1 of seg_text
        raw_st = lead + st
        raw_en = min(len(char_boxes) - 1, lead + st + len(seg_text) - 1)
        seg_x0 = char_boxes[raw_st][1]
        seg_x1 = char_boxes[raw_en][2]
        is_ul = any(
            abs(ur.y0 - ly1) <= 5.0 and (min(ur.x1, seg_x1) - max(ur.x0, seg_x0)) >= 8.0
            for ur in underlines
        )
        segments.append((seg_text, is_ul))
    return segments


def parse_pdf() -> list[dict[str, Any]]:
    doc = pymupdf.open(PDF_PATH)
    events: list[dict[str, Any]] = []

    for pno in range(3, len(doc)):
        page = doc[pno]
        underlines: list[pymupdf.Rect] = []
        for d in page.get_drawings():
            r = d["rect"]
            fill = d.get("fill")
            if r.height <= 2.5 and r.width >= 5.0 and fill is not None and max(fill) < 0.5:
                underlines.append(r)

        page_items: list[dict[str, Any]] = []
        for b in page.get_text("dict")["blocks"]:
            if b["type"] == 1:
                page_items.append({
                    "type": "img",
                    "pno": pno,
                    "y": b["bbox"][1],
                    "x": b["bbox"][0],
                    "bbox": b["bbox"],
                })
            elif b["type"] == 0:
                for l in b["lines"]:
                    txt = "".join(s["text"] for s in l["spans"])
                    t_strip = txt.strip()
                    if not t_strip:
                        continue
                    if pno == 3 and l["bbox"][1] < 55:
                        continue
                    if re.match(r"^CHƯƠNG\s+[IVX]+\.", t_strip) or t_strip in CHAPTER_WRAP_LINES:
                        continue
                    segs = extract_line_segments(l, underlines)
                    for seg_idx, (seg_txt, is_ul) in enumerate(segs):
                        page_items.append({
                            "type": "txt",
                            "pno": pno,
                            "y": l["bbox"][1],
                            "x": l["bbox"][0] + seg_idx * 0.01,
                            "bbox": l["bbox"],
                            "txt": seg_txt,
                            "ul": is_ul,
                        })

        page_items.sort(key=lambda it: (round(it["y"], 1), round(it["x"], 3)))
        events.extend(page_items)

    q_starts = [
        i for i, ev in enumerate(events)
        if ev["type"] == "txt" and re.match(r"^Câu\s+\d+\s*[\.:]", ev["txt"])
    ]
    assert len(q_starts) == 600, f"Expected 600 questions, got {len(q_starts)}"

    records: list[dict[str, Any]] = []
    for qi, s_idx in enumerate(q_starts):
        e_idx = q_starts[qi + 1] if qi + 1 < len(q_starts) else len(events)
        chunk = events[s_idx:e_idx]

        first_txt = chunk[0]["txt"]
        m_q = re.match(r"^Câu\s+(\d+)\s*[\.:]\s*(.*)$", first_txt)
        assert m_q, f"Bad header: {first_txt}"
        qid = int(m_q.group(1))
        assert qid == qi + 1, f"Expected Câu {qi+1}, got {qid}"

        # Identify images and text items
        img_events = [ev for ev in chunk if ev["type"] == "img"]
        txt_events = [ev for ev in chunk if ev["type"] == "txt"]

        # Detect any caption-only text (like '1   2' in Câu 362) between img and first option '1. '
        caption_events: list[dict[str, Any]] = []
        if img_events:
            first_img_pos = next(i for i, ev in enumerate(chunk) if ev["type"] == "img")
            last_img_pos = max(i for i, ev in enumerate(chunk) if ev["type"] == "img")
            for ev in chunk[first_img_pos + 1:]:
                if ev["type"] == "txt":
                    if re.match(r"^1\.\s", ev["txt"]):
                        break
                    # For side-by-side Câu 475, option 1. starts BEFORE img_events in y-order, so text after img is wrapped option 1
                    if qid == 475:
                        break
                    caption_events.append(ev)

        caption_set = {id(ev) for ev in caption_events}

        # Parse question stem and options (supports 2-column layouts like 1/3 on row 1 and 2/4 on row 2)
        stem_lines: list[str] = [m_q.group(2)]
        options_map: dict[int, tuple[list[str], bool]] = {}

        cur_opt_num: int | None = None

        for ev in txt_events[1:]:
            if id(ev) in caption_set:
                continue
            t = ev["txt"]
            m_opt = re.match(r"^([1-4])\.\s*(.*)$", t)
            if m_opt:
                opt_num = int(m_opt.group(1))
                # Start a new option if not yet seen and sequential or multi-column (opt_num not in options_map)
                if opt_num not in options_map and (opt_num == 1 or len(options_map) >= 1):
                    cur_opt_num = opt_num
                    options_map[cur_opt_num] = ([m_opt.group(2)], ev["ul"])
                    continue

            if cur_opt_num is None:
                stem_lines.append(t)
            else:
                lines_list, was_ul = options_map[cur_opt_num]
                lines_list.append(t)
                if ev["ul"]:
                    options_map[cur_opt_num] = (lines_list, True)

        sorted_nums = sorted(options_map.keys())
        assert sorted_nums == list(range(1, len(sorted_nums) + 1)), f"Q{qid} non-contiguous option numbers: {sorted_nums}"
        options_raw = [(num, options_map[num][0], options_map[num][1]) for num in sorted_nums]

        question_text = clean_join(stem_lines)
        options = [clean_join(lines) for _, lines, _ in options_raw]
        correct_candidates = [num for num, _, is_ul in options_raw if is_ul]

        assert len(options) in (2, 3, 4), f"Q{qid} unexpected options count: {len(options)} -> {options}"
        assert len(correct_candidates) == 1, f"Q{qid} underline match error: {correct_candidates} | opts={options_raw}"

        image_rel: str | None = None
        if img_events:
            image_rel = save_question_image(doc, qid, img_events, caption_events)

        cid, cname = get_chapter(qid)
        records.append({
            "id": qid,
            "chapterId": cid,
            "chapterName": cname,
            "question": question_text,
            "options": options,
            "correct": correct_candidates[0],
            "image": image_rel,
            "page": chunk[0]["pno"] + 1,
            "timeLimit": 60 if qid >= 486 else 45,
        })

    return records


def main() -> None:
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    records = parse_pdf()
    OUT_JSON.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
    img_count = sum(1 for r in records if r["image"])
    print(f"Extracted {len(records)} questions and {img_count} images -> {OUT_JSON}")


if __name__ == "__main__":
    main()
