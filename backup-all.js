/* 全部資料備份：每一頁右上角都有，一次匯出或匯入看板、股票、財務、日記、朋友、行事曆設定與備忘錄。
   用來搬到其他網址、瀏覽器或電腦。資料只在瀏覽器與下載的檔案之間移動，不會上傳。 */

(() => {
  const FORMAT = "personal-pages-backup";
  // 要搬的 localStorage 項目；json 表示內容必須是 JSON
  const ITEMS = [
    { key: "kanban-boards", label: "看板", json: true, count: (d) => `${d.boards?.reduce((n, b) => n + (b.cards?.length || 0), 0) ?? 0} 張卡片` },
    { key: "kanban", label: "看板（舊版資料）", json: true },
    { key: "todos", label: "看板（舊版資料）", json: true },
    { key: "stock-records", label: "股票", json: true, count: (d) => `${(d.trades?.length || 0) + (d.dividends?.length || 0)} 筆交易與股利` },
    { key: "finance", label: "財務", json: true, count: (d) => `${d.entries?.length || 0} 筆收支` },
    { key: "finance-entries-collapsed", label: "財務（明細收合）", json: false },
    { key: "diary", label: "日記", json: true, count: (d) => `${Object.keys(d.entries || {}).length} 篇` },
    { key: "friends", label: "朋友", json: true, count: (d) => `${d.friends?.length || 0} 位` },
    { key: "calendar", label: "行事曆設定", json: true, count: (d) => `${d.accounts?.length || 0} 個 Google 帳號` },
    { key: "calendar-memo", label: "行事曆備忘錄", json: false },
    { key: "theme", label: "深色／淺色模式", json: false },
  ];
  const HIDDEN = new Set(["kanban", "todos", "finance-entries-collapsed", "theme"]); // 不在摘要裡顯示

  const pad = (n) => String(n).padStart(2, "0");
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  function read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  // 摘要：每一頁有幾筆資料
  function summary(data) {
    return ITEMS.filter((item) => !HIDDEN.has(item.key) && data[item.key] != null)
      .map((item) => {
        if (!item.count) return `・${item.label}`;
        try {
          return `・${item.label}：${item.count(JSON.parse(data[item.key]))}`;
        } catch {
          return `・${item.label}`;
        }
      })
      .join("\n");
  }

  function exportAll() {
    const data = {};
    ITEMS.forEach(({ key }) => {
      const value = read(key);
      if (value != null) data[key] = value;
    });
    if (!Object.keys(data).some((k) => !HIDDEN.has(k))) {
      alert("這個瀏覽器目前沒有任何資料可以匯出。");
      return;
    }
    const file = { format: FORMAT, version: 1, exportedAt: new Date().toISOString(), data };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `全部資料備份-${today()}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    status.textContent = `已匯出：\n${summary(data)}`;
  }

  // 檢查備份檔，只接受認得的項目，JSON 項目必須能解析
  function parseBackup(text) {
    let file;
    try {
      file = JSON.parse(text);
    } catch {
      return null;
    }
    if (!file || file.format !== FORMAT || !file.data || typeof file.data !== "object") return null;
    const data = {};
    ITEMS.forEach(({ key, json }) => {
      const value = file.data[key];
      if (typeof value !== "string") return;
      if (json) {
        try {
          const parsed = JSON.parse(value);
          if (!parsed || typeof parsed !== "object") return;
        } catch {
          return;
        }
      }
      data[key] = value;
    });
    return Object.keys(data).length ? data : null;
  }

  async function importAll(file) {
    const data = parseBackup(await file.text());
    if (!data) {
      alert("無法匯入：這個檔案不是「全部資料備份」的檔案。\n（單一頁面的備份請到那一頁按匯入。）");
      return;
    }
    const message =
      `要匯入「${file.name}」嗎？\n\n${summary(data)}\n\n` +
      "檔案裡有的項目，會取代這個瀏覽器裡目前的資料；檔案裡沒有的項目維持不變。\n" +
      "如果這裡已經有資料，建議先按「全部匯出」備份。";
    if (!confirm(message)) return;
    try {
      Object.entries(data).forEach(([key, value]) => localStorage.setItem(key, value));
    } catch {
      alert("匯入失敗：瀏覽器無法儲存資料（可能是無痕模式或空間不足）。");
      return;
    }
    location.reload();
  }

  /* ---------- 畫面 ---------- */

  const ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/></svg>';
  const CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

  const dialog = document.createElement("dialog");
  dialog.className = "dialog backup-dialog";
  dialog.setAttribute("aria-labelledby", "backup-all-title");
  dialog.innerHTML = `
    <div class="dialog-body">
      <header class="dialog-head">
        <h2 id="backup-all-title">全部資料備份</h2>
        <button type="button" class="icon-btn" data-close title="關閉" aria-label="關閉">${CLOSE}</button>
      </header>
      <p class="backup-text">看板、股票、財務、日記、朋友、行事曆設定與備忘錄，一次匯出成一個檔案，或從這個檔案全部匯入。</p>
      <div class="backup-actions">
        <button type="button" class="btn" data-action="export">全部匯出</button>
        <button type="button" class="btn" data-action="import">全部匯入</button>
        <input type="file" accept=".json,application/json" hidden>
      </div>
      <p class="backup-status" role="status"></p>
      <footer class="dialog-foot">
        <span class="spacer"></span>
        <button type="button" class="btn" data-close>關閉</button>
      </footer>
    </div>`;
  document.body.append(dialog);

  const status = dialog.querySelector(".backup-status");
  const fileInput = dialog.querySelector('input[type="file"]');

  dialog.querySelector('[data-action="export"]').addEventListener("click", exportAll);
  dialog.querySelector('[data-action="import"]').addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (file) importAll(file);
  });
  dialog.querySelectorAll("[data-close]").forEach((btn) => btn.addEventListener("click", () => dialog.close()));
  // 只能按關閉鈕離開
  dialog.addEventListener("cancel", (e) => e.preventDefault());
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.preventDefault();
  });

  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon-btn";
  button.title = "全部資料備份（一次匯出／匯入所有頁面）";
  button.setAttribute("aria-label", "全部資料備份");
  button.innerHTML = ICON;
  button.addEventListener("click", () => {
    status.textContent = "";
    dialog.showModal();
  });

  // 放在右上角深色模式按鈕前面
  const actions = document.querySelector(".top-actions");
  const theme = document.getElementById("theme-toggle");
  if (actions) actions.insertBefore(button, theme && theme.parentElement === actions ? theme : null);
})();
