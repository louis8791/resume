/**
 * Google Sheets -> GitHub Actions 自動／手動同步腳本
 * 適用專案：https://github.com/louis8791/resume
 *
 * 使用方式：
 * 1. 開啟空白 Google 試算表 -> 擴充功能 -> Apps Script，貼上本檔後儲存並重整試算表。
 * 2. 點選上方選單「履歷網站 -> 1. 設定 GitHub 連線」，填入 repo 與 Fine-grained PAT。
 * 3. 點選「履歷網站 -> 2. 初始化工作表（從網站匯入目前資料）」。
 * 4. 點選「履歷網站 -> 3. 開啟改完自動同步（60 秒防抖）」。
 * 5. 平時編輯完會自動防抖同步，也可隨時按「立即同步到網站」。
 */

const DEFAULT_REPO = 'louis8791/resume';
const DEFAULT_BRANCH = 'main';
const DISPATCH_EVENT_TYPE = 'sync-from-sheet';
const DEBOUNCE_SECONDS = 60;
const MAX_PAYLOAD_BYTES = 60000; // GitHub repository_dispatch client_payload 上限為 65,535 bytes
const MAX_LOG_ROWS = 30;

const DATA_SHEETS = ['projects', 'skills', 'history', 'profile'];
const LOG_SHEET = '_sync_log';

const PROP_REPO = 'GH_REPO';
const PROP_TOKEN = 'GH_TOKEN';
const PROP_LAST_EDIT_MS = 'LAST_EDIT_MS';
const PROP_LAST_HASH = 'LAST_SYNC_HASH';
const PROP_LAST_STATUS = 'LAST_SYNC_STATUS';

const GROUP_NAMES = {
  1: '影像與影音',
  2: '資料分析',
  3: 'AI 應用',
  4: '平台與工具',
};
const GROUP_NAME_TO_ID = {
  '影像與影音': 1,
  '資料分析': 2,
  'AI 應用': 3,
  '平台與工具': 4,
};

const DEFAULT_PROFILE = [
  ['page_title', '張謦安 Louis Chang ｜ AI 應用工程師作品集', '瀏覽器分頁標題'],
  ['meta_description', '張謦安的作品與履歷。從法律辯論走進 AI 工程，開發影像檢測、影音編輯與資料分析工具。', '搜尋引擎摘要'],
  ['role', 'AI APPLICATION ENGINEER', '首頁職稱標籤'],
  ['hero_headline', '從法律辯論走進 AI 開發。', '首頁大標'],
  ['hero_summary', '我在台北從事 AI 應用開發。我用 Python 做影像檢測、影音剪輯和資料分析工具，讓人能回頭查證 AI 的每個判斷。', '首頁簡介'],
  ['story_heading_line1', '從辯論場到', '關於我標題第一行'],
  ['story_heading_line2', '開發現場', '關於我標題第二行'],
  ['story_p1', '在輔仁大學法律系讀書、帶演辯社時，我習慣先問「這個結論的依據在哪裡？」現在做 AI 工具，我把這個問題帶進了產品設計。', '關於我第一段'],
  ['story_p2', '例如，事件雷達會保留每則新聞的來源，影音工作台讓人從摘要找到原話。就算重新執行字幕模型，使用者校對過的文字也會保留下來。', '關於我第二段'],
  ['github_url', 'https://github.com/louis8791', 'GitHub 個人主頁連結'],
  ['github_label', 'GitHub / louis8791 ↗', '頁尾 GitHub 顯示文字'],
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('履歷網站')
    .addItem('立即同步到網站', 'syncNowManual')
    .addSeparator()
    .addItem('1. 設定 GitHub 連線', 'configureGitHub')
    .addItem('2. 初始化工作表（從網站匯入目前資料）', 'initializeFromGitHub')
    .addItem('3. 開啟改完自動同步（60 秒防抖）', 'enableAutoSync')
    .addItem('關閉改完自動同步', 'disableAutoSync')
    .addSeparator()
    .addItem('查看同步狀態', 'showSyncStatus')
    .addToUi();
}

function configureGitHub() {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  const currentRepo = props.getProperty(PROP_REPO) || DEFAULT_REPO;

  const repoRes = ui.prompt(
    '設定 GitHub Repository',
    `請輸入 owner/repo（目前：${currentRepo}）`,
    ui.ButtonSet.OK_CANCEL
  );
  if (repoRes.getSelectedButton() !== ui.Button.OK) return;
  const repo = repoRes.getResponseText().trim() || currentRepo;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    ui.alert('格式錯誤', 'Repository 格式必須為 owner/repo，例如 louis8791/resume', ui.ButtonSet.OK);
    return;
  }

  const tokenRes = ui.prompt(
    '設定 GitHub Fine-grained PAT',
    '請貼上僅授權此 repo「Contents: Read and write」的 Fine-grained Token（留空可沿用現有設定）：',
    ui.ButtonSet.OK_CANCEL
  );
  if (tokenRes.getSelectedButton() !== ui.Button.OK) return;
  const token = tokenRes.getResponseText().trim();

  props.setProperty(PROP_REPO, repo);
  if (token) {
    props.setProperty(PROP_TOKEN, token);
  }
  if (!props.getProperty(PROP_TOKEN)) {
    ui.alert('尚未設定 Token', '已儲存 repo，但尚未設定 GitHub Token，請再執行一次並貼上 Token。', ui.ButtonSet.OK);
    return;
  }
  ui.alert('設定完成', `已連線至 ${repo}。\n接下來請執行「2. 初始化工作表」。`, ui.ButtonSet.OK);
}

function initializeFromGitHub() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  const repo = props.getProperty(PROP_REPO) || DEFAULT_REPO;

  const confirm = ui.alert(
    '初始化工作表',
    `將從 https://raw.githubusercontent.com/${repo}/${DEFAULT_BRANCH}/content.json 匯入資料，\n並建立或覆寫 projects / skills / history / profile 四個分頁。\n確定要繼續嗎？`,
    ui.ButtonSet.YES_NO
  );
  if (confirm !== ui.Button.YES) return;

  const url = `https://raw.githubusercontent.com/${repo}/${DEFAULT_BRANCH}/content.json`;
  const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) {
    ui.alert('匯入失敗', `無法讀取 ${url}（HTTP ${resp.getResponseCode()}）`, ui.ButtonSet.OK);
    return;
  }
  const data = JSON.parse(resp.getContentText('UTF-8'));

  // 1. projects
  const projectHeaders = ['enabled', 'group', 'date', 'title', 'text', 'order', 'image', 'caption', 'headline', 'url'];
  const projectRows = (data.projects || []).map(p => [
    true,
    GROUP_NAMES[p.group] || String(p.group || ''),
    String(p.date || ''),
    String(p.title || ''),
    String(p.text || ''),
    p.order !== undefined && p.order !== null ? String(p.order) : '',
    String(p.image || ''),
    String(p.caption || ''),
    String(p.headline || ''),
    String(p.url || ''),
  ]);
  const projSheet = setupSheet_(ss, 'projects', projectHeaders, projectRows);
  if (projectRows.length > 0) {
    projSheet.getRange(2, 1, Math.max(projectRows.length + 20, 30), 1).insertCheckboxes();
    const groupRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(Object.values(GROUP_NAMES), true)
      .setAllowInvalid(false)
      .build();
    projSheet.getRange(2, 2, Math.max(projectRows.length + 20, 30), 1).setDataValidation(groupRule);
    projSheet.getRange(2, 3, Math.max(projectRows.length + 20, 30), 1).setNumberFormat('@');
  }
  projSheet.setColumnWidths(1, 10, 140);
  projSheet.setColumnWidth(1, 75);
  projSheet.setColumnWidth(4, 220);
  projSheet.setColumnWidth(5, 380);
  projSheet.setColumnWidth(8, 260);
  projSheet.setColumnWidth(9, 220);
  projSheet.setColumnWidth(10, 260);

  // 2. skills
  const skillHeaders = ['enabled', 'category', 'items'];
  const skillRows = (data.skills || []).map(pair => [true, String(pair[0] || ''), String(pair[1] || '')]);
  const skillSheet = setupSheet_(ss, 'skills', skillHeaders, skillRows);
  skillSheet.getRange(2, 1, Math.max(skillRows.length + 10, 15), 1).insertCheckboxes();
  skillSheet.setColumnWidth(1, 75);
  skillSheet.setColumnWidth(2, 180);
  skillSheet.setColumnWidth(3, 520);

  // 3. history
  const historyHeaders = ['enabled', 'period', 'entry'];
  const historyRows = (data.history || []).map(pair => [true, String(pair[0] || ''), String(pair[1] || '')]);
  const historySheet = setupSheet_(ss, 'history', historyHeaders, historyRows);
  historySheet.getRange(2, 1, Math.max(historyRows.length + 10, 20), 1).insertCheckboxes();
  historySheet.getRange(2, 2, Math.max(historyRows.length + 10, 20), 1).setNumberFormat('@');
  historySheet.setColumnWidth(1, 75);
  historySheet.setColumnWidth(2, 160);
  historySheet.setColumnWidth(3, 460);

  // 4. profile
  const profileMap = data.profile || {};
  const profileRows = DEFAULT_PROFILE.map(([k, defaultVal, note]) => [
    k,
    profileMap[k] !== undefined ? String(profileMap[k]) : defaultVal,
    note,
  ]);
  const profileSheet = setupSheet_(ss, 'profile', ['key', 'value', 'note'], profileRows);
  profileSheet.setColumnWidth(1, 180);
  profileSheet.setColumnWidth(2, 520);
  profileSheet.setColumnWidth(3, 200);

  ensureLogSheet_(ss);
  ui.alert(
    '初始化完成',
    `已建立 projects（${projectRows.length} 筆）、skills（${skillRows.length} 筆）、history（${historyRows.length} 筆）與 profile（${profileRows.length} 筆）。`,
    ui.ButtonSet.OK
  );
}

function enableAutoSync() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  clearTriggersByHandler_('onInstalledEdit');
  clearTriggersByHandler_('runDebouncedSync');

  ScriptApp.newTrigger('onInstalledEdit')
    .forSpreadsheet(ss)
    .onEdit()
    .create();

  ui.alert(
    '已開啟自動同步',
    `之後只要編輯 projects / skills / history / profile 分頁，\n會在停止編輯 ${DEBOUNCE_SECONDS} 秒後自動同步一次到 GitHub Actions。\n（也可隨時點「立即同步到網站」手動觸發）`,
    ui.ButtonSet.OK
  );
}

function disableAutoSync() {
  clearTriggersByHandler_('onInstalledEdit');
  clearTriggersByHandler_('runDebouncedSync');
  SpreadsheetApp.getUi().alert('已關閉自動同步', '之後僅在手動點選「立即同步到網站」時才會同步。', SpreadsheetApp.ButtonSet.OK);
}

function showSyncStatus() {
  const props = PropertiesService.getScriptProperties();
  const repo = props.getProperty(PROP_REPO) || DEFAULT_REPO;
  const hasToken = Boolean(props.getProperty(PROP_TOKEN));
  const autoEnabled = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'onInstalledEdit');
  const lastStatus = props.getProperty(PROP_LAST_STATUS) || '尚未同步';

  SpreadsheetApp.getUi().alert(
    '履歷網站同步狀態',
    [
      `目標 Repo：${repo}`,
      `GitHub Token：${hasToken ? '已設定' : '尚未設定'}`,
      `改完自動同步：${autoEnabled ? `已開啟（停止編輯 ${DEBOUNCE_SECONDS} 秒後同步）` : '未開啟'}`,
      `最後同步結果：${lastStatus}`,
      `Actions 網址：https://github.com/${repo}/actions`,
    ].join('\n'),
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function syncNowManual() {
  clearTriggersByHandler_('runDebouncedSync');
  syncToGitHub_(true);
}

/**
 * Installable onEdit trigger: 只記錄最後編輯時間並確保最多只有一個防抖排程存在。
 */
function onInstalledEdit(e) {
  if (!e || !e.range) return;
  const sheetName = e.range.getSheet().getName();
  if (!DATA_SHEETS.includes(sheetName)) return;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    props.setProperty(PROP_LAST_EDIT_MS, String(Date.now()));

    const hasPending = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'runDebouncedSync');
    if (!hasPending) {
      ScriptApp.newTrigger('runDebouncedSync')
        .timeBased()
        .after(DEBOUNCE_SECONDS * 1000)
        .create();
    }
  } finally {
    lock.releaseLock();
  }
}

/**
 * Debounce worker: 若距離最後編輯尚未滿 DEBOUNCE_SECONDS，延後重排；否則執行同步。
 */
function runDebouncedSync() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    clearTriggersByHandler_('runDebouncedSync');
    const props = PropertiesService.getScriptProperties();
    const lastEditMs = Number(props.getProperty(PROP_LAST_EDIT_MS) || '0');
    const elapsedMs = Date.now() - lastEditMs;
    const waitMs = DEBOUNCE_SECONDS * 1000 - elapsedMs;

    if (waitMs > 5000) {
      ScriptApp.newTrigger('runDebouncedSync')
        .timeBased()
        .after(waitMs)
        .create();
      return;
    }
  } finally {
    lock.releaseLock();
  }

  syncToGitHub_(false);
}

function syncToGitHub_(isManual) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  const repo = props.getProperty(PROP_REPO) || DEFAULT_REPO;
  const token = props.getProperty(PROP_TOKEN);
  const mode = isManual ? 'manual' : 'auto';

  if (!token) {
    const msg = '尚未設定 GitHub Token，請先執行「1. 設定 GitHub 連線」。';
    recordSyncLog_(ss, mode, 'ERROR', msg);
    if (isManual) SpreadsheetApp.getUi().alert('同步失敗', msg, SpreadsheetApp.ButtonSet.OK);
    return;
  }

  let content;
  try {
    content = buildAndValidateContent_(ss);
  } catch (err) {
    const msg = String(err.message || err);
    props.setProperty(PROP_LAST_STATUS, `驗證失敗（${formatNow_()}）：${msg}`);
    recordSyncLog_(ss, mode, 'ERROR', msg);
    if (isManual) SpreadsheetApp.getUi().alert('資料檢查未通過（未送出）', msg, SpreadsheetApp.ButtonSet.OK);
    return;
  }

  const contentJson = JSON.stringify(content);
  const contentHash = sha256Hex_(contentJson);
  if (!isManual && props.getProperty(PROP_LAST_HASH) === contentHash) {
    recordSyncLog_(ss, mode, 'SKIPPED', '內容與上次同步相同，略過觸發');
    return;
  }

  const dispatchBody = JSON.stringify({
    event_type: DISPATCH_EVENT_TYPE,
    client_payload: {
      source: 'google-sheets',
      updated_at: new Date().toISOString(),
      content: content,
    },
  });

  const payloadBytes = Utilities.newBlob(dispatchBody).getBytes().length;
  if (payloadBytes > MAX_PAYLOAD_BYTES) {
    const msg = `資料大小 ${payloadBytes} bytes 超過安全上限 ${MAX_PAYLOAD_BYTES} bytes，請精簡內容或改用其他同步管道。`;
    props.setProperty(PROP_LAST_STATUS, `失敗（${formatNow_()}）：${msg}`);
    recordSyncLog_(ss, mode, 'ERROR', msg);
    if (isManual) SpreadsheetApp.getUi().alert('同步失敗', msg, SpreadsheetApp.ButtonSet.OK);
    return;
  }

  const url = `https://api.github.com/repos/${repo}/dispatches`;
  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    payload: dispatchBody,
    muteHttpExceptions: true,
  });

  const code = resp.getResponseCode();
  if (code === 204) {
    const summary = `已送出同步（${content.projects.length} 專案 / ${content.skills.length} 技能 / ${content.history.length} 經歷）`;
    props.setProperty(PROP_LAST_HASH, contentHash);
    props.setProperty(PROP_LAST_STATUS, `成功（${formatNow_()}）：${summary}`);
    recordSyncLog_(ss, mode, 'OK', summary);
    if (isManual) {
      SpreadsheetApp.getUi().alert(
        '已送出同步',
        `${summary}\n\n約 30～60 秒後網站即會更新。\n進度可至：https://github.com/${repo}/actions`,
        SpreadsheetApp.ButtonSet.OK
      );
    }
  } else {
    const errDetail = `GitHub API HTTP ${code}：${resp.getContentText().slice(0, 300)}`;
    props.setProperty(PROP_LAST_STATUS, `失敗（${formatNow_()}）：${errDetail}`);
    recordSyncLog_(ss, mode, 'ERROR', errDetail);
    if (isManual) SpreadsheetApp.getUi().alert('同步失敗', errDetail, SpreadsheetApp.ButtonSet.OK);
  }
}

function buildAndValidateContent_(ss) {
  const projectRows = readTable_(ss, 'projects', ['group', 'date', 'title', 'text']);
  const skillRows = readTable_(ss, 'skills', ['category', 'items']);
  const historyRows = readTable_(ss, 'history', ['period', 'entry']);
  const profileRows = readTable_(ss, 'profile', ['key', 'value']);

  const projects = [];
  const seenTitles = new Set();
  const seenOrders = new Map();
  let featuredCount = 0;

  projectRows.forEach((row, i) => {
    const rowNum = i + 2;
    if (isRowCompletelyEmpty_(row)) return;
    if (!isEnabled_(row.enabled)) return;

    const groupVal = parseGroup_(row.group, rowNum);
    const date = (row.date || '').trim();
    const title = (row.title || '').trim();
    const text = (row.text || '').trim();
    if (!date) throw new Error(`projects 第 ${rowNum} 列缺少 date`);
    if (!title) throw new Error(`projects 第 ${rowNum} 列缺少 title`);
    if (!text) throw new Error(`projects 第 ${rowNum} 列（${title}）缺少 text`);
    if (seenTitles.has(title)) throw new Error(`projects 出現重複標題：「${title}」（第 ${rowNum} 列）`);
    seenTitles.add(title);

    const item = { group: groupVal, date, title, text };

    const rawOrder = (row.order || '').trim();
    if (rawOrder !== '') {
      if (!/^[1-9]\d*$/.test(rawOrder)) {
        throw new Error(`projects 第 ${rowNum} 列（${title}）的 order 必須是正整數，目前為：${rawOrder}`);
      }
      const orderNum = Number(rawOrder);
      if (seenOrders.has(orderNum)) {
        throw new Error(`projects 精選順序 order=${orderNum} 重複：「${seenOrders.get(orderNum)}」與「${title}」`);
      }
      seenOrders.set(orderNum, title);

      const image = (row.image || '').trim();
      const caption = (row.caption || '').trim();
      const headline = (row.headline || '').trim();
      const url = (row.url || '').trim();
      if (!image || image.includes('/') || image.includes('..')) {
        throw new Error(`projects 第 ${rowNum} 列（${title}）的精選圖片檔名無效：${image}`);
      }
      if (!caption) throw new Error(`projects 第 ${rowNum} 列（${title}）為精選作品，必須填寫 caption`);
      if (!headline) throw new Error(`projects 第 ${rowNum} 列（${title}）為精選作品，必須填寫 headline`);
      if (url && !url.startsWith('https://')) {
        throw new Error(`projects 第 ${rowNum} 列（${title}）的 url 必須以 https:// 開頭`);
      }

      item.order = orderNum;
      item.image = image;
      item.caption = caption;
      item.headline = headline;
      item.url = url;
      featuredCount += 1;
    }

    projects.push(item);
  });

  if (projects.length === 0) throw new Error('projects 啟用筆數為 0，已取消同步');
  if (featuredCount < 2) throw new Error('精選作品（有填 order 且已啟用）至少需 2 筆');

  const skills = [];
  skillRows.forEach((row, i) => {
    const rowNum = i + 2;
    if (isRowCompletelyEmpty_(row)) return;
    if (!isEnabled_(row.enabled)) return;
    const category = (row.category || '').trim();
    const items = (row.items || '').trim();
    if (!category || !items) throw new Error(`skills 第 ${rowNum} 列不可有空白欄位`);
    skills.push([category, items]);
  });
  if (skills.length === 0) throw new Error('skills 啟用筆數為 0，已取消同步');

  const history = [];
  historyRows.forEach((row, i) => {
    const rowNum = i + 2;
    if (isRowCompletelyEmpty_(row)) return;
    if (!isEnabled_(row.enabled)) return;
    const period = (row.period || '').trim();
    const entry = (row.entry || '').trim();
    if (!period || !entry) throw new Error(`history 第 ${rowNum} 列不可有空白欄位`);
    history.push([period, entry]);
  });
  if (history.length === 0) throw new Error('history 啟用筆數為 0，已取消同步');

  const profile = {};
  profileRows.forEach((row, i) => {
    const rowNum = i + 2;
    if (isRowCompletelyEmpty_(row)) return;
    const key = (row.key || '').trim();
    const value = (row.value || '').trim();
    if (!key) return;
    if (!value) throw new Error(`profile 第 ${rowNum} 列（${key}）的 value 不可為空`);
    profile[key] = value;
  });
  if (profile.github_url && !profile.github_url.startsWith('https://')) {
    throw new Error('profile 的 github_url 必須以 https:// 開頭');
  }

  return { profile, projects, skills, history };
}

function readTable_(ss, sheetName, requiredHeaders) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) throw new Error(`找不到分頁「${sheetName}」，請先執行初始化工作表`);
  const values = sheet.getDataRange().getDisplayValues();
  if (values.length < 2) return [];

  const headers = values[0].map(h => String(h).trim());
  requiredHeaders.forEach(req => {
    if (!headers.includes(req)) {
      throw new Error(`分頁「${sheetName}」缺少必要欄位標題：${req}`);
    }
  });

  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const obj = {};
    headers.forEach((h, c) => {
      if (h) obj[h] = values[r][c];
    });
    rows.push(obj);
  }
  return rows;
}

function parseGroup_(raw, rowNum) {
  const val = String(raw || '').trim();
  if (GROUP_NAME_TO_ID[val]) return GROUP_NAME_TO_ID[val];
  if (/^[1-4]$/.test(val)) return Number(val);
  throw new Error(`projects 第 ${rowNum} 列的 group 無效：「${val}」（請選擇：${Object.values(GROUP_NAMES).join('、')}）`);
}

function isEnabled_(raw) {
  const val = String(raw === undefined || raw === null ? '' : raw).trim().toLowerCase();
  if (val === '' || val === 'true' || val === '1' || val === 'yes' || val === '是') return true;
  if (val === 'false' || val === '0' || val === 'no' || val === '否') return false;
  throw new Error(`enabled 欄位值無法判讀：${raw}`);
}

function isRowCompletelyEmpty_(obj) {
  return Object.keys(obj).every(k => {
    if (k === 'enabled') return true;
    return String(obj[k] || '').trim() === '';
  });
}

function setupSheet_(ss, name, headers, rows) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  } else {
    sheet.clear();
  }
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#f3f4f6');
  sheet.setFrozenRows(1);
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
  return sheet;
}

function ensureLogSheet_(ss) {
  let sheet = ss.getSheetByName(LOG_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(LOG_SHEET);
    sheet.getRange(1, 1, 1, 4).setValues([['time', 'mode', 'status', 'detail']]).setFontWeight('bold').setBackground('#f3f4f6');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 170);
    sheet.setColumnWidth(2, 80);
    sheet.setColumnWidth(3, 90);
    sheet.setColumnWidth(4, 520);
  }
  return sheet;
}

function recordSyncLog_(ss, mode, status, detail) {
  const sheet = ensureLogSheet_(ss);
  sheet.insertRowAfter(1);
  sheet.getRange(2, 1, 1, 4).setValues([[formatNow_(), mode, status, detail]]);
  const totalRows = sheet.getLastRow();
  if (totalRows > MAX_LOG_ROWS + 1) {
    sheet.deleteRows(MAX_LOG_ROWS + 2, totalRows - (MAX_LOG_ROWS + 1));
  }
}

function clearTriggersByHandler_(handlerName) {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === handlerName) {
      ScriptApp.deleteTrigger(t);
    }
  });
}

function sha256Hex_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

function formatNow_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss');
}
