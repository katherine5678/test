const STORAGE_KEY = "finance";
const THEME_KEY = "theme";

// 收入與支出存在同一張表；存錢＝從現金移到存款，提領＝從存款移回現金
const KINDS = {
  income: { label: "收入", categoryLabel: "類別", categories: ["薪資", "獎金", "發票中獎", "二手拍賣", "其他收入"] },
  // 支出分類可以自己新增、改名、刪除（存在 state.categories）
  expense: {
    label: "支出",
    categoryLabel: "類別",
    get categories() {
      return state.categories.map((c) => c.name);
    },
  },
  save: { label: "存錢", categoryLabel: "存到哪個帳戶", categories: [] },
  withdraw: { label: "提領", categoryLabel: "從哪個帳戶提領", categories: [] },
};

const FALLBACK_CATEGORY = "其他支出";

// 內建支出分類與辨識用的關鍵字（比對商店名稱；分類名稱本身也算關鍵字）
const DEFAULT_CATEGORIES = [
  ["餐飲", ["餐", "食", "麵", "飯", "咖啡", "星巴克", "STARBUCKS", "路易莎", "麥當勞", "肯德基", "摩斯", "漢堡", "早餐", "小吃", "火鍋", "燒肉", "壽司", "拉麵", "便當", "飲", "茶", "50嵐", "清心", "可不可", "CAFE", "COFFEE", "RESTAURANT", "FOODPANDA", "UBEREATS", "熊貓", "烘焙", "麵包", "甜點"]],
  ["生活雜貨", ["超市", "全聯", "家樂福", "美廉社", "好市多", "COSTCO", "7-ELEVEN", "統一超商", "全家", "萊爾富", "OK超商", "屈臣氏", "康是美", "寶雅", "大創", "IKEA", "特力屋", "生活百貨"]],
  ["網購", ["YAHOO", "蝦皮", "SHOPEE", "MOMO", "PCHOME", "博客來", "AMAZON", "淘寶", "TAOBAO", "購物中心", "購物網", "露天", "樂天"]],
  ["交通", ["加油", "中油", "台塑", "捷運", "悠遊卡", "一卡通", "高鐵", "台鐵", "UBER", "計程車", "大都會", "停車", "ETC", "遠通", "GOGORO", "IRENT", "租車"]],
  ["醫療", ["診所", "醫院", "藥局", "藥房", "牙醫", "中醫", "眼科", "醫學", "健保", "CLINIC", "HOSPITAL", "PHARMACY"]],
  ["美容", ["醫美", "美髮", "髮廊", "髮型", "美容", "美甲", "美睫", "SPA", "美學"]],
  ["服飾", ["UNIQLO", "ZARA", "H&M", "GU", "NET", "服飾", "鞋", "成衣", "LATIV", "NIKE", "ADIDAS"]],
  ["娛樂", ["影城", "電影", "威秀", "秀泰", "國賓", "KTV", "錢櫃", "好樂迪", "STEAM", "PLAYSTATION", "NINTENDO", "誠品", "書店", "健身"]],
  ["旅遊", ["飯店", "酒店", "旅館", "民宿", "HOTEL", "AGODA", "BOOKING", "AIRBNB", "KLOOK", "KKDAY", "航空", "AIRLINES", "AIRWAYS", "旅行社"]],
  ["訂閱", ["NETFLIX", "SPOTIFY", "APPLE.COM", "ITUNES", "GOOGLE", "YOUTUBE", "DISNEY", "KKBOX", "CHATGPT", "OPENAI", "ANTHROPIC", "CLAUDE", "ADOBE", "MICROSOFT", "DROPBOX", "NOTION"]],
  ["電信網路", ["中華電信", "台灣大哥大", "台灣大", "遠傳", "台灣之星", "亞太電信", "電信", "寬頻"]],
  ["生活繳費", ["台電", "電費", "水費", "自來水", "瓦斯", "天然氣", "管理費"]],
  ["房租", ["租金"]],
  ["保險", ["人壽", "產險"]],
  ["卡費", []],
  [FALLBACK_CATEGORY, []],
].map(([name, keywords]) => ({ name, keywords }));

const FILTERS = [
  { id: "all", label: "全部" },
  { id: "income", label: "收入" },
  { id: "expense", label: "支出" },
  { id: "saving", label: "存錢／提領" },
];

const ICON_PATHS = {
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  download: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
  upload: '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}

function iconButton(name, label, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "icon-btn";
  btn.innerHTML = icon(name);
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.addEventListener("click", onClick);
  return btn;
}

const statsEl = document.getElementById("stats");
const monthLabel = document.getElementById("month-label");
const filterEl = document.getElementById("kind-filter");
const entriesTable = document.getElementById("entries-table");
const incomeTable = document.getElementById("income-table");
const expenseTable = document.getElementById("expense-table");
const monthsTable = document.getElementById("months-table");
const categoryList = document.getElementById("category-list");
const themeToggle = document.getElementById("theme-toggle");
const themeLabel = document.getElementById("theme-label");

let state = load();
let viewMonth = monthKey(new Date()); // 目前查看的月份 "YYYY-MM"
let filter = "all";

/* ---------- 資料 ---------- */

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// merchantRules：信用卡帳單的商店名稱 → 使用者指定的類別，之後匯入同一家商店會自動套用
function emptyState() {
  return {
    entries: [],
    settings: { startSavings: 0, startCash: 0, savingGoal: 0 },
    merchantRules: {},
    categories: structuredClone(DEFAULT_CATEGORIES),
  };
}

// 整理支出分類：沒有就用內建的；用過但不在清單裡的分類補進去；一定有「其他支出」
function normalizeCategories(list, entries) {
  const categories = [];
  const seen = new Set();
  const add = (name, keywords = []) => {
    name = typeof name === "string" ? name.trim() : "";
    if (!name || seen.has(name)) return;
    seen.add(name);
    categories.push({ name, keywords: keywords.filter((k) => typeof k === "string" && k.trim()).map((k) => k.trim()) });
  };
  (Array.isArray(list) ? list : structuredClone(DEFAULT_CATEGORIES)).forEach((c) => {
    if (c && typeof c === "object") add(c.name, Array.isArray(c.keywords) ? c.keywords : []);
  });
  entries.forEach((e) => e.kind === "expense" && add(e.category));
  add(FALLBACK_CATEGORY);
  // 「其他支出」固定放最後
  const fallback = categories.findIndex((c) => c.name === FALLBACK_CATEGORY);
  categories.push(...categories.splice(fallback, 1));
  return categories;
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.entries)) {
      return {
        ...emptyState(),
        ...saved,
        settings: { ...emptyState().settings, ...saved.settings },
        merchantRules: saved.merchantRules || {},
        categories: normalizeCategories(saved.categories, saved.entries),
      };
    }
  } catch {}
  return emptyState();
}

// 依商店名稱判斷支出分類：先看使用者改過的商店，再找分類關鍵字。
// 比對到最長關鍵字的分類優先；一樣長時清單後面的優先（自己新增的分類排在內建分類後面，較明確）
function categorize(merchant) {
  const key = merchantKey(merchant);
  const remembered = state.merchantRules[key];
  if (remembered && state.categories.some((c) => c.name === remembered)) return remembered;
  let best = null;
  let bestLength = 0;
  state.categories.forEach((c) => {
    if (c.name === FALLBACK_CATEGORY) return;
    [c.name, ...c.keywords].forEach((word) => {
      const w = merchantKey(word);
      if (w && w.length >= bestLength && key.includes(w)) {
        best = c.name;
        bestLength = w.length;
      }
    });
  });
  return best || FALLBACK_CATEGORY;
}

// 手動輸入了清單裡沒有的支出分類：加進分類清單
function ensureCategory(name) {
  if (name && !state.categories.some((c) => c.name === name)) {
    const fallback = state.categories.findIndex((c) => c.name === FALLBACK_CATEGORY);
    state.categories.splice(fallback === -1 ? state.categories.length : fallback, 0, { name, keywords: [] });
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 無法儲存時（例如無痕模式）仍可正常使用
  }
}

function update() {
  save();
  render();
}

/* ---------- 日期與金額 ---------- */

// 商店名稱比對用：全形轉半形、去掉空白、英文轉大寫
function merchantKey(name) {
  return name.normalize("NFKC").replace(/\s+/g, "").toUpperCase();
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function dateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function monthKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

function monthLabelOf(month) {
  const [y, m] = month.split("-").map(Number);
  return `${y} 年 ${m} 月`;
}

function shiftMonth(month, delta) {
  const [y, m] = month.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

const money = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 0 });

function fmt(n) {
  return money.format(Math.round(n));
}

function signed(n) {
  return (n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n));
}

/* ---------- 計算 ---------- */

function monthTotals(month) {
  const totals = { income: 0, expense: 0, save: 0, withdraw: 0 };
  state.entries.forEach((e) => {
    if (e.date.startsWith(month)) totals[e.kind] += e.amount;
  });
  totals.net = totals.income - totals.expense; // 結餘
  totals.saved = totals.save - totals.withdraw; // 存錢淨額
  return totals;
}

// 到某個月月底為止的累積存款與現金餘額
function balancesUntil(month) {
  let savings = state.settings.startSavings;
  let cash = state.settings.startCash;
  state.entries.forEach((e) => {
    if (e.date.slice(0, 7) > month) return;
    if (e.kind === "income") cash += e.amount;
    if (e.kind === "expense") cash -= e.amount;
    if (e.kind === "save") { cash -= e.amount; savings += e.amount; }
    if (e.kind === "withdraw") { cash += e.amount; savings -= e.amount; }
  });
  return { savings, cash };
}

/* ---------- 畫面 ---------- */

function render() {
  monthLabel.textContent = monthLabelOf(viewMonth);
  document.getElementById("month-today").hidden = viewMonth === monthKey(new Date());
  renderStats();
  renderFilter();
  renderEntries();
  renderBreakdown(incomeTable, "income", "來源");
  renderBreakdown(expenseTable, "expense", "類別");
  renderMonths();
}

function stat(label, value, { note = "", cls = "", color = "" } = {}) {
  const el = document.createElement("div");
  el.className = "stat " + cls;
  if (color) el.style.setProperty("--tile-color", `var(${color})`);
  el.innerHTML = '<span class="stat-label"></span><span class="stat-value"></span><span class="stat-note"></span>';
  el.querySelector(".stat-label").textContent = label;
  el.querySelector(".stat-value").textContent = value;
  el.querySelector(".stat-note").textContent = note;
  return el;
}

function renderStats() {
  const t = monthTotals(viewMonth);
  const { savings, cash } = balancesUntil(viewMonth);
  const goal = state.settings.savingGoal;

  const savedTile = stat("本月存錢", fmt(t.saved), {
    color: "--todo",
    note: goal ? `目標 ${fmt(goal)} · 達成 ${Math.max(0, Math.round((t.saved / goal) * 100))}%` : (t.withdraw ? `存入 ${fmt(t.save)} · 提領 ${fmt(t.withdraw)}` : ""),
  });
  if (goal) {
    const bar = document.createElement("div");
    bar.className = "goal-bar";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-label", "存錢目標達成率");
    const pct = Math.min(100, Math.max(0, (t.saved / goal) * 100));
    bar.setAttribute("aria-valuenow", String(Math.round(pct)));
    bar.innerHTML = `<span style="width:${pct}%"></span>`;
    savedTile.append(bar);
  }

  statsEl.replaceChildren(
    stat("本月收入", fmt(t.income), { color: "--urgent" }),
    stat("本月支出", fmt(t.expense), { color: "--done" }),
    stat("本月結餘", signed(t.net), { note: "收入 − 支出", cls: t.net > 0 ? "gain" : t.net < 0 ? "loss" : "", color: "--doing" }),
    savedTile,
    stat("累積存款", fmt(savings), { note: "到本月底", color: "--todo" }),
    stat("現金餘額", fmt(cash), { note: cash < 0 ? "低於 0，可按右上角齒輪設定起始現金" : "到本月底", cls: cash < 0 ? "warn" : "", color: "--accent" }),
  );
}

function renderFilter() {
  filterEl.replaceChildren(...FILTERS.map((f) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = f.label;
    btn.className = f.id === filter ? "active" : "";
    btn.setAttribute("aria-pressed", String(f.id === filter));
    btn.addEventListener("click", () => {
      filter = f.id;
      render();
    });
    return btn;
  }));
}

function cell(text, cls = "") {
  const td = document.createElement("td");
  td.textContent = text;
  if (cls) td.className = cls;
  return td;
}

function headRow(...labels) {
  const thead = document.createElement("thead");
  const tr = document.createElement("tr");
  labels.forEach(([label, cls = ""]) => {
    const th = document.createElement("th");
    th.textContent = label;
    if (cls) th.className = cls;
    tr.append(th);
  });
  thead.append(tr);
  return thead;
}

function emptyRow(colspan, text) {
  const tr = document.createElement("tr");
  const td = cell(text, "empty");
  td.colSpan = colspan;
  tr.append(td);
  return tr;
}

// 金額帶正負號：收入、提領讓現金增加，支出、存錢讓現金減少
function amountCell(entry) {
  const plus = entry.kind === "income" || entry.kind === "withdraw";
  const td = cell((plus ? "+" : "−") + fmt(entry.amount), "num");
  if (entry.kind === "income") td.classList.add("gain");
  if (entry.kind === "expense") td.classList.add("loss");
  return td;
}

function renderEntries() {
  const matches = (e) =>
    filter === "all" || e.kind === filter || (filter === "saving" && (e.kind === "save" || e.kind === "withdraw"));
  const rows = state.entries
    .filter((e) => e.date.startsWith(viewMonth) && matches(e))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  const tbody = document.createElement("tbody");
  if (!rows.length) tbody.append(emptyRow(6, "這個月還沒有紀錄"));
  rows.forEach((entry) => {
    const tr = document.createElement("tr");
    const [, m, d] = entry.date.split("-").map(Number);
    const kind = document.createElement("td");
    kind.innerHTML = `<span class="side-tag ${entry.kind}"></span>`;
    kind.firstChild.textContent = KINDS[entry.kind].label;

    const actions = document.createElement("td");
    actions.className = "actions";
    const wrap = document.createElement("span");
    wrap.className = "row-actions";
    wrap.append(
      iconButton("edit", "編輯", () => openEntryDialog(entry.kind, entry)),
      iconButton("trash", "刪除", () => deleteEntry(entry)),
    );
    actions.append(wrap);

    // 帳單匯入的紀錄：備註欄先顯示商店名稱，再顯示銀行與卡號末四碼
    const source = entry.merchant ? [entry.bank, entry.card].filter(Boolean).join(" ") : "";
    const noteText = [entry.merchant, entry.note].filter(Boolean).join(" · ");
    const note = cell(noteText, "note");
    if (source) {
      const tag = document.createElement("span");
      tag.className = "card-source";
      tag.textContent = source;
      note.append(tag);
    }
    if (noteText) note.title = [noteText, source].filter(Boolean).join("\n");
    tr.append(cell(`${m}/${d}`), kind, cell(entry.category || ""), amountCell(entry), note, actions);
    tr.addEventListener("dblclick", (e) => {
      if (!e.target.closest("button")) openEntryDialog(entry.kind, entry);
    });
    tbody.append(tr);
  });

  entriesTable.replaceChildren(headRow(["日期"], ["類型"], ["類別／帳戶"], ["金額", "num"], ["備註"], [""]), tbody);
  document.getElementById("entries-count").textContent = rows.length ? `${rows.length} 筆` : "";
}

/* ---------- 本月明細收合 ---------- */

const COLLAPSE_KEY = "finance-entries-collapsed";
const entriesPanel = document.getElementById("entries-panel");
const entriesToggle = document.getElementById("entries-toggle");

function setEntriesCollapsed(collapsed) {
  entriesPanel.classList.toggle("collapsed", collapsed);
  entriesToggle.setAttribute("aria-expanded", String(!collapsed));
  entriesToggle.title = collapsed ? "展開明細" : "收合明細";
}

try {
  setEntriesCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
} catch {
  setEntriesCollapsed(false);
}

entriesToggle.addEventListener("click", () => {
  const collapsed = !entriesPanel.classList.contains("collapsed");
  setEntriesCollapsed(collapsed);
  try {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
  } catch {}
});

// 本月收入來源、支出分類：金額由大到小，附占比
function renderBreakdown(table, kind, label) {
  const sums = new Map();
  state.entries.forEach((e) => {
    if (e.kind !== kind || !e.date.startsWith(viewMonth)) return;
    const key = e.category || "未分類";
    sums.set(key, (sums.get(key) || 0) + e.amount);
  });
  const total = [...sums.values()].reduce((a, b) => a + b, 0);
  const rows = [...sums].sort((a, b) => b[1] - a[1]);

  const tbody = document.createElement("tbody");
  if (!rows.length) tbody.append(emptyRow(3, `這個月沒有${KINDS[kind].label}`));
  rows.forEach(([name, amount]) => {
    const tr = document.createElement("tr");
    tr.append(cell(name), cell(fmt(amount), "num"), cell(`${Math.round((amount / total) * 100)}%`, "num"));
    tbody.append(tr);
  });

  const parts = [headRow([label], ["金額", "num"], ["占比", "num"]), tbody];
  if (rows.length > 1) {
    const tfoot = document.createElement("tfoot");
    const tr = document.createElement("tr");
    tr.append(cell("合計"), cell(fmt(total), "num"), cell("100%", "num"));
    tfoot.append(tr);
    parts.push(tfoot);
  }
  table.replaceChildren(...parts);
}

// 每月總覽：所有有紀錄的月份（加上目前查看的月份），新的在上面；點一下切換到那個月
function renderMonths() {
  const months = new Set(state.entries.map((e) => e.date.slice(0, 7)));
  months.add(viewMonth);
  const list = [...months].sort().reverse();

  const tbody = document.createElement("tbody");
  list.forEach((month) => {
    const t = monthTotals(month);
    const { savings, cash } = balancesUntil(month);
    const tr = document.createElement("tr");
    tr.className = "clickable" + (month === viewMonth ? " current" : "");
    tr.title = `查看 ${monthLabelOf(month)}`;
    tr.append(
      cell(month.replace("-", "/")),
      cell(fmt(t.income), "num"),
      cell(fmt(t.expense), "num"),
      cell(signed(t.net), "num " + (t.net > 0 ? "gain" : t.net < 0 ? "loss" : "")),
      cell(fmt(t.saved), "num"),
      cell(fmt(savings), "num"),
      cell(fmt(cash), "num"),
    );
    tr.addEventListener("click", () => {
      viewMonth = month;
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    tbody.append(tr);
  });

  monthsTable.replaceChildren(
    headRow(["月份"], ["收入", "num"], ["支出", "num"], ["結餘", "num"], ["存錢", "num"], ["累積存款", "num"], ["現金餘額", "num"]),
    tbody,
  );
}

/* ---------- 月份切換 ---------- */

const prevBtn = document.getElementById("month-prev");
const nextBtn = document.getElementById("month-next");
prevBtn.innerHTML = icon("left");
nextBtn.innerHTML = icon("right");
prevBtn.addEventListener("click", () => {
  viewMonth = shiftMonth(viewMonth, -1);
  render();
});
nextBtn.addEventListener("click", () => {
  viewMonth = shiftMonth(viewMonth, 1);
  render();
});
document.getElementById("month-today").addEventListener("click", () => {
  viewMonth = monthKey(new Date());
  render();
});

/* ---------- 新增／編輯 ---------- */

const entryDialog = document.getElementById("entry-dialog");
const entryForm = document.getElementById("entry-form");
const deleteBtn = document.getElementById("entry-delete");
let editingEntry = null; // null 代表新增

deleteBtn.innerHTML = icon("trash");

function selectedKind() {
  return entryForm.elements.kind.value;
}

// 依類型切換類別欄的名稱與建議選項（內建類別＋用過的類別）
function syncKind() {
  const kind = selectedKind();
  document.getElementById("category-label").textContent = KINDS[kind].categoryLabel;
  const used = state.entries.filter((e) => e.kind === kind && e.category).map((e) => e.category);
  const options = [...new Set([...KINDS[kind].categories, ...used])];
  categoryList.replaceChildren(...options.map((c) => new Option(c)));
  // 收入、支出一定要有類別；存錢、提領的帳戶可以不填
  entryForm.elements.category.required = kind === "income" || kind === "expense";
  if (!editingEntry) document.getElementById("entry-title").textContent = `新增${KINDS[kind].label}`;
}

entryForm.querySelectorAll('input[name="kind"]').forEach((radio) => radio.addEventListener("change", syncKind));

function defaultDate() {
  // 查看本月時預設今天，其他月份預設該月 1 號
  const today = new Date();
  return viewMonth === monthKey(today) ? dateKey(today) : `${viewMonth}-01`;
}

function openEntryDialog(kind, entry = null) {
  editingEntry = entry;
  const f = entryForm.elements;
  f.kind.value = entry?.kind || kind;
  f.date.value = entry?.date || defaultDate();
  f.amount.value = entry?.amount ?? "";
  f.category.value = entry?.category || "";
  f.note.value = entry?.note || "";
  document.getElementById("entry-title").textContent = entry ? `編輯紀錄${entry.merchant ? `：${entry.merchant}` : ""}` : "";
  deleteBtn.hidden = !entry;
  syncKind();
  entryDialog.showModal();
  f.amount.focus();
}

entryForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = entryForm.elements;
  const amount = Number(f.amount.value);
  if (!(amount > 0)) return;

  const entry = editingEntry || { id: newId(), createdAt: Date.now() };
  entry.kind = selectedKind();
  entry.date = f.date.value;
  entry.amount = amount;
  const category = f.category.value.trim();
  // 改了帳單匯入紀錄的類別：記住這家商店，下次匯入自動套用
  if (entry.merchant && category && category !== entry.category && entry.kind === "expense") {
    state.merchantRules[merchantKey(entry.merchant)] = category;
  }
  if (category) entry.category = category;
  else delete entry.category;
  if (entry.kind === "expense") ensureCategory(category);
  const note = f.note.value.trim();
  if (note) entry.note = note;
  else delete entry.note;
  if (!editingEntry) state.entries.push(entry);

  // 新增到別的月份時，切換過去讓使用者看到
  viewMonth = entry.date.slice(0, 7);
  entryDialog.close();
  update();
});

function deleteEntry(entry) {
  const [, m, d] = entry.date.split("-").map(Number);
  const what = `${m}/${d} ${KINDS[entry.kind].label}${entry.category ? `「${entry.category}」` : ""} ${fmt(entry.amount)} 元`;
  if (!confirm(`確定要刪除 ${what} 嗎？`)) return false;
  state.entries = state.entries.filter((e) => e !== entry);
  update();
  return true;
}

deleteBtn.addEventListener("click", () => {
  if (editingEntry && deleteEntry(editingEntry)) entryDialog.close();
});

document.querySelectorAll("[data-add]").forEach((btn) => {
  btn.addEventListener("click", () => openEntryDialog(btn.dataset.add));
});

entryDialog.addEventListener("close", () => (editingEntry = null));

/* ---------- 起始金額與存錢目標 ---------- */

const settingsDialog = document.getElementById("settings-dialog");
const settingsForm = document.getElementById("settings-form");
const settingsBtn = document.getElementById("settings-btn");
settingsBtn.innerHTML = icon("settings");

settingsBtn.addEventListener("click", () => {
  const f = settingsForm.elements;
  const { startSavings, startCash, savingGoal } = state.settings;
  f.startSavings.value = startSavings || "";
  f.startCash.value = startCash || "";
  f.savingGoal.value = savingGoal || "";
  settingsDialog.showModal();
});

settingsForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = settingsForm.elements;
  state.settings = {
    startSavings: Number(f.startSavings.value) || 0,
    startCash: Number(f.startCash.value) || 0,
    savingGoal: Number(f.savingGoal.value) || 0,
  };
  settingsDialog.close();
  update();
});

/* ---------- 管理支出分類 ---------- */

const categoriesDialog = document.getElementById("categories-dialog");
const categoriesForm = document.getElementById("categories-form");
const categoryEditor = document.getElementById("category-editor");
let draftCategories = []; // 編輯中的分類；orig 是原本的名稱（新增的沒有）

const splitKeywords = (text) => [...new Set(text.split(/[、,，;；\n]+/).map((s) => s.trim()).filter(Boolean))];

function usageCount(name) {
  return state.entries.filter((e) => e.kind === "expense" && e.category === name).length;
}

function renderCategoryEditor() {
  categoryEditor.replaceChildren(...draftCategories.map((cat) => {
    const li = document.createElement("li");
    const fixed = cat.orig === FALLBACK_CATEGORY;

    const name = document.createElement("input");
    name.type = "text";
    name.maxLength = 20;
    name.value = cat.name;
    name.readOnly = fixed;
    name.setAttribute("aria-label", "分類名稱");
    name.addEventListener("input", () => {
      cat.name = name.value;
      name.classList.remove("invalid");
    });

    const keywords = document.createElement("input");
    keywords.type = "text";
    keywords.className = "keywords";
    keywords.value = cat.keywords.join("、");
    keywords.readOnly = fixed;
    keywords.setAttribute("aria-label", `${cat.name || "新分類"}的商店名稱關鍵字`);
    if (fixed) keywords.style.visibility = "hidden";
    keywords.addEventListener("input", () => (cat.keywords = splitKeywords(keywords.value)));

    const remove = iconButton("trash", "刪除分類", () => {
      const used = cat.orig ? usageCount(cat.orig) : 0;
      if (used && !confirm(`「${cat.orig}」有 ${used} 筆支出，刪除後這些支出會改為「${FALLBACK_CATEGORY}」。確定要刪除嗎？`)) return;
      draftCategories = draftCategories.filter((c) => c !== cat);
      renderCategoryEditor();
    });
    remove.disabled = fixed;

    li.append(name, keywords, remove);
    return li;
  }));
}

document.getElementById("categories-btn").addEventListener("click", () => {
  draftCategories = state.categories.map((c) => ({ orig: c.name, name: c.name, keywords: [...c.keywords] }));
  renderCategoryEditor();
  categoriesDialog.showModal();
});

document.getElementById("category-add").addEventListener("click", () => {
  // 新分類放在「其他支出」前面
  const fallback = draftCategories.findIndex((c) => c.orig === FALLBACK_CATEGORY);
  const cat = { name: "", keywords: [] };
  if (fallback === -1) draftCategories.push(cat);
  else draftCategories.splice(fallback, 0, cat);
  renderCategoryEditor();
  categoryEditor.querySelectorAll("li")[draftCategories.indexOf(cat)].querySelector("input").focus();
});

categoriesForm.addEventListener("submit", (e) => {
  e.preventDefault();
  // 名稱不能空白或重複
  const inputs = categoryEditor.querySelectorAll("li > input:first-child");
  const names = draftCategories.map((c) => c.name.trim());
  const badIndex = names.findIndex((n, i) => !n || names.indexOf(n) !== i);
  if (badIndex !== -1) {
    inputs[badIndex].classList.add("invalid");
    inputs[badIndex].focus();
    alert(names[badIndex] ? `分類「${names[badIndex]}」重複了。` : "分類名稱不能空白。");
    return;
  }

  // 改名、刪除：同步更新支出紀錄與記住的商店分類
  const renamed = new Map(draftCategories.filter((c) => c.orig).map((c) => [c.orig, c.name.trim()]));
  const mapName = (name) => (renamed.has(name) ? renamed.get(name) : FALLBACK_CATEGORY);
  state.entries.forEach((entry) => {
    if (entry.kind === "expense" && entry.category) entry.category = mapName(entry.category);
  });
  Object.keys(state.merchantRules).forEach((k) => {
    const next = mapName(state.merchantRules[k]);
    if (next === FALLBACK_CATEGORY) delete state.merchantRules[k];
    else state.merchantRules[k] = next;
  });
  state.categories = draftCategories.map((c) => ({ name: c.name.trim(), keywords: c.keywords }));
  categoriesDialog.close();

  // 從帳單匯入、目前在「其他支出」的消費，若符合新的關鍵字就問要不要重新分類
  const matches = state.entries
    .filter((entry) => entry.kind === "expense" && entry.merchant && entry.category === FALLBACK_CATEGORY)
    .map((entry) => [entry, categorize(entry.merchant)])
    .filter(([, category]) => category !== FALLBACK_CATEGORY);
  if (matches.length) {
    const sample = matches.slice(0, 5).map(([entry, category]) => `・${entry.merchant} → ${category}`).join("\n");
    const more = matches.length > 5 ? `\n…等 ${matches.length} 筆` : "";
    if (confirm(`有 ${matches.length} 筆在「${FALLBACK_CATEGORY}」的帳單消費符合關鍵字，要重新分類嗎？\n\n${sample}${more}`)) {
      matches.forEach(([entry, category]) => (entry.category = category));
    }
  }
  update();
});

// 對話視窗：只能按儲存、取消或關閉鈕離開，避免點到外面或按 Esc 時打好的內容不見
[entryDialog, settingsDialog, categoriesDialog].forEach((dialog) => {
  dialog.querySelectorAll("[data-close]").forEach((btn) => {
    if (btn.classList.contains("icon-btn")) btn.innerHTML = icon("close");
    btn.addEventListener("click", () => dialog.close());
  });
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.preventDefault();
  });
  dialog.addEventListener("cancel", (e) => e.preventDefault());
});

/* ---------- 匯出／匯入 ---------- */

const exportBtn = document.getElementById("export-btn");
const importBtn = document.getElementById("import-btn");
const importFile = document.getElementById("import-file");
exportBtn.innerHTML = icon("download");
importBtn.innerHTML = icon("upload");

exportBtn.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `財務規劃-${dateKey(new Date())}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
});

// 檢查匯入的資料格式，並整理成可用的狀態；格式不對時回傳 null
function parseImport(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.entries)) return null;
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const num = (v) => (Number.isFinite(v) ? v : 0);
  const entries = data.entries
    .filter((e) => e && Object.hasOwn(KINDS, e.kind) && /^\d{4}-\d{2}-\d{2}$/.test(str(e.date)) && Number.isFinite(e.amount) && e.amount > 0)
    .map((e) => {
      const entry = { id: str(e.id) || newId(), kind: e.kind, date: str(e.date), amount: e.amount, createdAt: num(e.createdAt) };
      ["category", "note", "merchant", "bank", "card", "importKey"].forEach((key) => {
        if (str(e[key])) entry[key] = str(e[key]);
      });
      return entry;
    });
  const s = data.settings || {};
  const merchantRules = {};
  Object.entries(data.merchantRules && typeof data.merchantRules === "object" ? data.merchantRules : {}).forEach(([k, v]) => {
    if (str(k) && str(v)) merchantRules[str(k)] = str(v);
  });
  return {
    entries,
    settings: { startSavings: num(s.startSavings), startCash: num(s.startCash), savingGoal: num(s.savingGoal) },
    merchantRules,
    categories: normalizeCategories(data.categories, entries),
  };
}

importBtn.addEventListener("click", () => importFile.click());

importFile.addEventListener("change", async () => {
  const file = importFile.files[0];
  importFile.value = ""; // 讓同一個檔案可以再選一次
  if (!file) return;

  let imported = null;
  try {
    imported = parseImport(JSON.parse(await file.text()));
  } catch {}
  if (!imported) {
    alert("無法匯入：這個檔案不是財務規劃的備份檔。");
    return;
  }

  const message =
    `要匯入「${file.name}」嗎？\n` +
    `內含 ${imported.entries.length} 筆紀錄。\n\n` +
    `匯入後會取代目前瀏覽器裡的所有財務資料，建議先按「匯出」備份。`;
  if (!confirm(message)) return;

  state = imported;
  update();
});

/* ---------- 深色模式 ---------- */

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function currentTheme() {
  return document.documentElement.dataset.theme || (systemDark.matches ? "dark" : "light");
}

function syncThemeButton() {
  const dark = currentTheme() === "dark";
  themeToggle.classList.toggle("is-dark", dark);
  themeLabel.textContent = dark ? "淺色模式" : "深色模式";
  themeToggle.setAttribute("aria-pressed", String(dark));
}

themeToggle.addEventListener("click", () => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {}
  syncThemeButton();
});

systemDark.addEventListener("change", syncThemeButton);

syncThemeButton();
render();
