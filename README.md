# 張謦安的個人作品集

[公開網站](https://louis8791.github.io/resume/)

## 修改與預覽

- 專案、技能與經歷放在 `content.json`。精選項目用連續的 order 排序，image 對應 images 裡的圖片，caption 註明來源。
- 首頁文案和結構在 `page.html.in`，版面在 `style.css`，圖廊互動和篩選在 `app.js`。
- 修改後執行 `python3 build.py`。程式會重建 index.html，請避免直接改這個產出檔。用瀏覽器開啟 index.html 預覽，或執行 `python3 -m http.server 8000 --bind 127.0.0.1` 在本機檢視。
- 確認照片、連結、五件精選、全部分類及手機排版後，將來源和 index.html 一起提交。

## Google Sheet 同步設定（按鈕手動＋改完自動防抖）

資料會由 Google Sheet 透過 Apps Script 送出 `repository_dispatch` 給 GitHub Actions（`.github/workflows/sync-and-deploy.yml`），經 `scripts/sync_sheet.py` 驗證後寫入 `content.json`、執行 `python3 build.py` 重建 `index.html` 並部署至 GitHub Pages。

1. **開啟 GitHub Pages Actions 部署**：到 GitHub repo 的 `Settings -> Pages -> Build and deployment -> Source` 改選 **GitHub Actions**。
2. **建立 Fine-grained PAT**：到 GitHub `Settings -> Developer settings -> Personal access tokens -> Fine-grained tokens` 建立只授權 `louis8791/resume`、權限為 `Contents: Read and write` 的 Token。
3. **貼上 Apps Script**：開啟一份新 Google 試算表 → `擴充功能 -> Apps Script`，將 `google_sheet/Code.gs` 全部貼上並儲存，重新整理試算表。
4. **初始化與啟用同步**：在試算表上方選單 `履歷網站` 依序執行：
   - `1. 設定 GitHub 連線`（填入 `louis8791/resume` 與 Token）
   - `2. 初始化工作表（從網站匯入目前資料）`（自動建立 `projects`、`skills`、`history`、`profile` 四個扁平分頁並匯入現有資料）
   - `3. 開啟改完自動同步（60 秒防抖）`（停止編輯 60 秒後自動同步一次；也可隨時按 `立即同步到網站` 立即送出）
5. **新增圖片**：精選作品的預覽圖需先放進 repo 的 `images/`，再於試算表 `projects` 分頁的 `image` 欄填寫檔名（例如 `aoi.png`）。若檔名不存在，GitHub Actions 會自動擋下並保留線上舊版。

## 版本還原

深色互動版對應 ff92ea8。可用下列指令另開資料夾預覽舊版，現有工作區不受影響。

```sh
git worktree add --detach ../resume-dark-preview ff92ea8
```

要在保留後續提交紀錄的情況下復原這次改版，先確認工作區乾淨，再以 git revert 反向提交改版的 commit。若已有後續修改，先確認差異再決定哪些檔案要保留。
