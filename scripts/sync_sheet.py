"""Validate and normalize Google Sheet payloads into content.json.

No external dependencies. Used by GitHub Actions and local verification.
"""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTENT_PATH = REPO_ROOT / "content.json"
IMAGES_DIR = REPO_ROOT / "images"

GROUP_NAMES = {
    1: "影像與影音",
    2: "資料分析",
    3: "AI 應用",
    4: "平台與工具",
}
GROUP_NAME_TO_ID = {name: gid for gid, name in GROUP_NAMES.items()}

PROFILE_KEYS = (
    "page_title",
    "meta_description",
    "role",
    "hero_headline",
    "hero_summary",
    "story_heading_line1",
    "story_heading_line2",
    "story_p1",
    "story_p2",
    "github_url",
    "github_label",
)

DEFAULT_PROFILE = {
    "page_title": "張謦安 Louis Chang ｜ AI 應用工程師作品集",
    "meta_description": "張謦安的作品與履歷。從法律辯論走進 AI 工程，開發影像檢測、影音編輯與資料分析工具。",
    "role": "AI APPLICATION ENGINEER",
    "hero_headline": "從法律辯論走進 AI 開發。",
    "hero_summary": "我在台北從事 AI 應用開發。我用 Python 做影像檢測、影音剪輯和資料分析工具，讓人能回頭查證 AI 的每個判斷。",
    "story_heading_line1": "從辯論場到",
    "story_heading_line2": "開發現場",
    "story_p1": "在輔仁大學法律系讀書、帶演辯社時，我習慣先問「這個結論的依據在哪裡？」現在做 AI 工具，我把這個問題帶進了產品設計。",
    "story_p2": "例如，事件雷達會保留每則新聞的來源，影音工作台讓人從摘要找到原話。就算重新執行字幕模型，使用者校對過的文字也會保留下來。",
    "github_url": "https://github.com/louis8791",
    "github_label": "GitHub / louis8791 ↗",
}


class ValidationError(ValueError):
    """Raised when incoming sheet data fails schema or safety checks."""


def _clean_str(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def _is_enabled(value: Any) -> bool:
    if value is None or value == "":
        return True
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if text in {"false", "0", "no", "n", "off", "否"}:
        return False
    if text in {"true", "1", "yes", "y", "on", "是"}:
        return True
    raise ValidationError(f"enabled 欄位值無法判讀：{value!r}（請填 TRUE 或 FALSE）")


def _parse_group(value: Any, row_label: str) -> int:
    if isinstance(value, int) and not isinstance(value, bool) and value in GROUP_NAMES:
        return value
    text = _clean_str(value)
    if text.isdigit() and int(text) in GROUP_NAMES:
        return int(text)
    if text in GROUP_NAME_TO_ID:
        return GROUP_NAME_TO_ID[text]
    valid = "、".join(f"{gid}:{name}" for gid, name in GROUP_NAMES.items())
    raise ValidationError(f"{row_label} 的 group 無效：{value!r}（允許值：{valid}）")


def _parse_order(value: Any, row_label: str) -> int | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ValidationError(f"{row_label} 的 order 必須為正整數：{value!r}")
    if isinstance(value, int):
        order = value
    elif isinstance(value, float) and value.is_integer():
        order = int(value)
    else:
        text = _clean_str(value)
        if not text:
            return None
        if not text.isdigit():
            raise ValidationError(f"{row_label} 的 order 必須為正整數：{value!r}")
        order = int(text)
    if order < 1:
        raise ValidationError(f"{row_label} 的 order 必須 >= 1：{order}")
    return order


def normalize_payload(raw: dict[str, Any], images_dir: Path = IMAGES_DIR) -> dict[str, Any]:
    """Validate and convert raw Sheet/Apps Script payload into content.json schema."""
    if not isinstance(raw, dict):
        raise ValidationError("Payload 最外層必須是 JSON 物件")

    content = raw.get("content", raw)
    if not isinstance(content, dict):
        raise ValidationError("Payload.content 必須是 JSON 物件")

    raw_projects = content.get("projects")
    if not isinstance(raw_projects, list) or not raw_projects:
        raise ValidationError("projects 不可為空，已中止同步以保護線上網站")

    projects: list[dict[str, Any]] = []
    seen_titles: set[str] = set()
    featured_refs: list[tuple[int, int, str]] = []  # (raw_order, project_index, title)

    for idx, item in enumerate(raw_projects, start=1):
        row_label = f"projects 第 {idx} 筆"
        if not isinstance(item, dict):
            raise ValidationError(f"{row_label} 必須是物件")
        if not _is_enabled(item.get("enabled", True)):
            continue

        group = _parse_group(item.get("group"), row_label)
        date = _clean_str(item.get("date"))
        title = _clean_str(item.get("title"))
        text = _clean_str(item.get("text"))

        if not date:
            raise ValidationError(f"{row_label}（{title or '未命名'}）缺少 date")
        if not title:
            raise ValidationError(f"{row_label} 缺少 title")
        if not text:
            raise ValidationError(f"{row_label}（{title}）缺少 text")
        if title in seen_titles:
            raise ValidationError(f"projects 出現重複標題：{title}")
        seen_titles.add(title)

        entry: dict[str, Any] = {
            "group": group,
            "date": date,
            "title": title,
            "text": text,
        }

        order = _parse_order(item.get("order"), f"{row_label}（{title}）")
        if order is not None:
            image = _clean_str(item.get("image"))
            caption = _clean_str(item.get("caption"))
            headline = _clean_str(item.get("headline"))
            url = _clean_str(item.get("url"))

            if not image or Path(image).name != image:
                raise ValidationError(f"{row_label}（{title}）的精選圖片檔名無效：{image!r}")
            if not (images_dir / image).is_file():
                raise ValidationError(
                    f"{row_label}（{title}）找不到圖片檔 images/{image}，請先將圖片上傳至 repo 的 images/ 資料夾"
                )
            if not caption:
                raise ValidationError(f"{row_label}（{title}）為精選作品，必須填寫 caption")
            if not headline:
                raise ValidationError(f"{row_label}（{title}）為精選作品，必須填寫 headline")
            if url and not url.startswith("https://"):
                raise ValidationError(f"{row_label}（{title}）的 url 必須以 https:// 開頭：{url!r}")

            featured_refs.append((order, len(projects), title))
            entry.update(
                {
                    "order": order,
                    "image": image,
                    "caption": caption,
                    "headline": headline,
                    "url": url,
                }
            )

        projects.append(entry)

    if not projects:
        raise ValidationError("啟用中的 projects 為 0 筆，已中止同步")

    if len(featured_refs) < 2:
        raise ValidationError("啟用中的精選作品（有填 order）至少需 2 筆，否則輪播控制無法正常運作")

    seen_orders: dict[int, str] = {}
    for raw_order, _, title in featured_refs:
        if raw_order in seen_orders:
            raise ValidationError(
                f"精選作品 order={raw_order} 重複：「{seen_orders[raw_order]}」與「{title}」"
            )
        seen_orders[raw_order] = title

    # Re-index unique positive orders to contiguous 1..N so disabling a card never breaks build.py
    for contiguous_order, (_, proj_idx, _) in enumerate(sorted(featured_refs, key=lambda x: x[0]), start=1):
        projects[proj_idx]["order"] = contiguous_order

    skills = _parse_pair_section(content.get("skills"), "skills", "category", "items")
    history = _parse_pair_section(content.get("history"), "history", "period", "entry")

    profile = dict(DEFAULT_PROFILE)
    raw_profile = content.get("profile")
    if raw_profile is not None:
        if isinstance(raw_profile, dict):
            profile_items = raw_profile.items()
        elif isinstance(raw_profile, list):
            profile_items = []
            for idx, row in enumerate(raw_profile, start=1):
                if isinstance(row, dict):
                    if not _is_enabled(row.get("enabled", True)):
                        continue
                    k = _clean_str(row.get("key"))
                    v = _clean_str(row.get("value"))
                    if k:
                        profile_items.append((k, v))
                elif isinstance(row, (list, tuple)) and len(row) >= 2:
                    k = _clean_str(row[0])
                    v = _clean_str(row[1])
                    if k:
                        profile_items.append((k, v))
                else:
                    raise ValidationError(f"profile 第 {idx} 筆格式無效")
        else:
            raise ValidationError("profile 必須是物件或 key/value 陣列")

        for k, v in profile_items:
            key = _clean_str(k)
            val = _clean_str(v)
            if key not in PROFILE_KEYS:
                continue
            if not val:
                raise ValidationError(f"profile 欄位 {key} 不可為空")
            profile[key] = val

    if not profile["github_url"].startswith("https://"):
        raise ValidationError(f"profile.github_url 必須以 https:// 開頭：{profile['github_url']!r}")

    return {
        "profile": profile,
        "projects": projects,
        "skills": skills,
        "history": history,
    }


def _parse_pair_section(raw_rows: Any, section: str, key_col: str, val_col: str) -> list[list[str]]:
    if not isinstance(raw_rows, list) or not raw_rows:
        raise ValidationError(f"{section} 不可為空，已中止同步")

    parsed: list[list[str]] = []
    for idx, row in enumerate(raw_rows, start=1):
        label = f"{section} 第 {idx} 筆"
        if isinstance(row, dict):
            if not _is_enabled(row.get("enabled", True)):
                continue
            left = _clean_str(row.get(key_col))
            right = _clean_str(row.get(val_col))
        elif isinstance(row, (list, tuple)) and len(row) == 2:
            left = _clean_str(row[0])
            right = _clean_str(row[1])
        else:
            raise ValidationError(f"{label} 格式無效")

        if not left or not right:
            raise ValidationError(f"{label} 不可有空白欄位（{key_col} / {val_col}）")
        parsed.append([left, right])

    if not parsed:
        raise ValidationError(f"啟用中的 {section} 為 0 筆，已中止同步")
    return parsed


def write_content_json(normalized: dict[str, Any], target: Path = CONTENT_PATH) -> None:
    text = json.dumps(normalized, ensure_ascii=False, indent=2) + "\n"
    target.write_text(text, encoding="utf-8")


def export_csv(content_path: Path, out_dir: Path) -> None:
    data = json.loads(content_path.read_text(encoding="utf-8"))
    out_dir.mkdir(parents=True, exist_ok=True)

    with (out_dir / "projects.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["enabled", "group", "date", "title", "text", "order", "image", "caption", "headline", "url"])
        for p in data["projects"]:
            writer.writerow(
                [
                    "TRUE",
                    GROUP_NAMES[p["group"]],
                    p["date"],
                    p["title"],
                    p["text"],
                    p.get("order", ""),
                    p.get("image", ""),
                    p.get("caption", ""),
                    p.get("headline", ""),
                    p.get("url", ""),
                ]
            )

    with (out_dir / "skills.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["enabled", "category", "items"])
        for cat, items in data["skills"]:
            writer.writerow(["TRUE", cat, items])

    with (out_dir / "history.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["enabled", "period", "entry"])
        for period, entry in data["history"]:
            writer.writerow(["TRUE", period, entry])

    profile = {**DEFAULT_PROFILE, **data.get("profile", {})}
    with (out_dir / "profile.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["key", "value"])
        for key in PROFILE_KEYS:
            writer.writerow([key, profile[key]])


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print("Usage: sync_sheet.py <apply|apply-github-event|export-csv> <path>", file=sys.stderr)
        return 2

    cmd = argv[1]
    if cmd == "apply" and len(argv) == 3:
        raw = json.loads(Path(argv[2]).read_text(encoding="utf-8"))
        normalized = normalize_payload(raw)
        write_content_json(normalized)
        print(
            f"Synced content.json: {len(normalized['projects'])} projects, "
            f"{len(normalized['skills'])} skills, {len(normalized['history'])} history items."
        )
        return 0

    if cmd == "apply-github-event" and len(argv) == 3:
        event = json.loads(Path(argv[2]).read_text(encoding="utf-8"))
        payload = event.get("client_payload")
        if not isinstance(payload, dict):
            raise ValidationError("GitHub event 缺少 client_payload")
        normalized = normalize_payload(payload)
        write_content_json(normalized)
        print(
            f"Synced content.json from GitHub event: {len(normalized['projects'])} projects, "
            f"{len(normalized['skills'])} skills, {len(normalized['history'])} history items."
        )
        return 0

    if cmd == "export-csv" and len(argv) == 3:
        export_csv(CONTENT_PATH, Path(argv[2]))
        print(f"Exported CSV templates to {argv[2]}")
        return 0

    print(f"Unknown command or wrong arguments: {argv[1:]}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    try:
        raise SystemExit(main(sys.argv))
    except ValidationError as err:
        print(f"Validation failed: {err}", file=sys.stderr)
        raise SystemExit(1)
