# 張謦安的個人作品集

[公開網站](https://louis8791.github.io/resume/)

## 修改與預覽

- 專案、技能與經歷放在 `content.json`。精選項目用連續的 order 排序，image 對應 images 裡的圖片，caption 註明來源。
- 首頁文案和結構在 `page.html.in`，版面在 `style.css`，圖廊互動和篩選在 `app.js`。
- 修改後執行 `python3 build.py`。程式會重建 index.html，請避免直接改這個產出檔。用瀏覽器開啟 index.html 預覽，或執行 `python3 -m http.server 8000 --bind 127.0.0.1` 在本機檢視。
- 確認照片、連結、五件精選、全部分類及手機排版後，將來源和 index.html 一起提交。GitHub Pages 使用 main 根目錄。

## 版本還原

深色互動版對應 ff92ea8。可用下列指令另開資料夾預覽舊版，現有工作區不受影響。

```sh
git worktree add --detach ../resume-dark-preview ff92ea8
```

要在保留後續提交紀錄的情況下復原這次改版，先確認工作區乾淨，再以 git revert 反向提交改版的 commit。若已有後續修改，先確認差異再決定哪些檔案要保留。
