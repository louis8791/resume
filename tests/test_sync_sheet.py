"""Unit tests for scripts/sync_sheet.py (stdlib only)."""
from __future__ import annotations

import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import sync_sheet  # noqa: E402


class SyncSheetTest(unittest.TestCase):
    def setUp(self) -> None:
        self.base_content = json.loads((REPO_ROOT / "content.json").read_text(encoding="utf-8"))

    def test_roundtrip_with_chinese_group_names(self) -> None:
        payload = {"content": copy.deepcopy(self.base_content)}
        for p in payload["content"]["projects"]:
            p["group"] = sync_sheet.GROUP_NAMES[p["group"]]
            p["enabled"] = "TRUE"
        normalized = sync_sheet.normalize_payload(payload)
        self.assertEqual(normalized, self.base_content)

    def test_disabling_featured_project_reindexes_order(self) -> None:
        payload = copy.deepcopy(self.base_content)
        for p in payload["projects"]:
            if p.get("order") == 2:
                p["enabled"] = False
        normalized = sync_sheet.normalize_payload(payload)
        featured_orders = sorted(p["order"] for p in normalized["projects"] if "order" in p)
        self.assertEqual(featured_orders, [1, 2, 3, 4])
        self.assertEqual(len(normalized["projects"]), len(self.base_content["projects"]) - 1)

    def test_duplicate_featured_order_rejected(self) -> None:
        payload = copy.deepcopy(self.base_content)
        for p in payload["projects"]:
            if p.get("order") == 2:
                p["order"] = 1
        with self.assertRaisesRegex(sync_sheet.ValidationError, "order=1 重複"):
            sync_sheet.normalize_payload(payload)

    def test_missing_image_file_rejected(self) -> None:
        payload = copy.deepcopy(self.base_content)
        payload["projects"][0]["image"] = "does-not-exist.png"
        with self.assertRaisesRegex(sync_sheet.ValidationError, "找不到圖片檔"):
            sync_sheet.normalize_payload(payload)

    def test_path_traversal_image_rejected(self) -> None:
        payload = copy.deepcopy(self.base_content)
        payload["projects"][0]["image"] = "../style.css"
        with self.assertRaisesRegex(sync_sheet.ValidationError, "圖片檔名無效"):
            sync_sheet.normalize_payload(payload)

    def test_non_https_url_rejected(self) -> None:
        payload = copy.deepcopy(self.base_content)
        payload["projects"][0]["url"] = "javascript:alert(1)"
        with self.assertRaisesRegex(sync_sheet.ValidationError, "https://"):
            sync_sheet.normalize_payload(payload)

    def test_empty_projects_rejected(self) -> None:
        payload = copy.deepcopy(self.base_content)
        payload["projects"] = []
        with self.assertRaisesRegex(sync_sheet.ValidationError, "不可為空"):
            sync_sheet.normalize_payload(payload)

    def test_duplicate_title_rejected(self) -> None:
        payload = copy.deepcopy(self.base_content)
        payload["projects"][1]["title"] = payload["projects"][0]["title"]
        with self.assertRaisesRegex(sync_sheet.ValidationError, "重複標題"):
            sync_sheet.normalize_payload(payload)

    def test_apply_github_event_cli_and_export_csv(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            event_path = tmp_path / "event.json"
            event_path.write_text(
                json.dumps({"client_payload": {"content": self.base_content}}, ensure_ascii=False),
                encoding="utf-8",
            )
            res = subprocess.run(
                [sys.executable, str(REPO_ROOT / "scripts" / "sync_sheet.py"), "apply-github-event", str(event_path)],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res.returncode, 0, res.stderr)

            csv_dir = tmp_path / "csv"
            res_csv = subprocess.run(
                [sys.executable, str(REPO_ROOT / "scripts" / "sync_sheet.py"), "export-csv", str(csv_dir)],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res_csv.returncode, 0, res_csv.stderr)
            for name in ("projects.csv", "skills.csv", "history.csv", "profile.csv"):
                self.assertTrue((csv_dir / name).is_file())


if __name__ == "__main__":
    unittest.main()
