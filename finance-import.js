/* 匯入信用卡帳單（PDF）：在瀏覽器裡用 PDF.js 開檔、讀出文字、找出消費明細，確認後存成支出。
   PDF 和密碼都不會離開這台電腦；密碼只用來開檔，不會儲存。
   需要 finance.js 先載入（state、update、KINDS、newId、fmt、icon、merchantKey、categorize）。 */

const PDFJS_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_INTEGRITY = "sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e";
const PDFJS_WORKER_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const BANKS = [
  { name: "中信", pattern: /中國信託|中信銀|CTBC/i },
  { name: "台新", pattern: /台新/ },
  { name: "富邦", pattern: /富邦|FUBON/i },
  { name: "匯豐", pattern: /匯豐|HSBC/i },
  { name: "玉山", pattern: /玉山|E\.?SUN/i },
];

// 帳單摘要（應繳金額、結帳日…）不是消費明細
const SUMMARY_PATTERN = /應繳|結帳日|繳款截止|截止日|上期|本期|循環信用|信用額度|可用額度|紅利|點數|合計|小計|總計/;

// 繳卡費的紀錄（金額為負）：已經在消費時記過支出，不用再匯入
const PAYMENT_PATTERN =/款項已收到|已收到|繳款|網銀|自動扣繳|自扣|轉帳繳|ATM|超商代收|PAYMENT|THANK/i;

const statementDialog = document.getElementById("statement-dialog");
const statementForm = document.getElementById("statement-form");
const statementFile = document.getElementById("statement-file");
const statementBank = document.getElementById("statement-bank");
const passwordRow = document.getElementById("statement-password-row");
const passwordInput = document.getElementById("statement-password");
const statementStatus = document.getElementById("statement-status");
const statementResult = document.getElementById("statement-result");
const statementTable = document.getElementById("statement-table");
const statementText = document.getElementById("statement-text");
const importBtnEl = document.getElementById("statement-import");

let pdfData = null; // 選好的 PDF 內容
let parsedRows = []; // 讀出的明細

/* ---------- PDF.js ---------- */

let pdfjsReady = null;

function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  pdfjsReady ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = PDFJS_URL;
    script.integrity = PDFJS_INTEGRITY;
    script.crossOrigin = "anonymous";
    script.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
      resolve(window.pdfjsLib);
    };
    script.onerror = () => {
      pdfjsReady = null;
      reject(new Error("load"));
    };
    document.head.append(script);
  });
  return pdfjsReady;
}

// 讀出每一頁的文字，依位置排成一行一行；每行保留每段文字的 x 座標，用來對齊表頭欄位
async function readPdfLines(data, password) {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: data.slice(), password, isEvalSupported: false }).promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = content.items
      .filter((it) => it.str && it.str.trim())
      .map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width }));
    // y 座標相近（同一行）的放在一起
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const pageLines = [];
    items.forEach((it) => {
      const line = pageLines.find((l) => Math.abs(l.y - it.y) < 3);
      if (line) line.items.push(it);
      else pageLines.push({ page: p, y: it.y, items: [it] });
    });
    pageLines.forEach((l) => l.items.sort((a, b) => a.x - b.x));
    lines.push(...pageLines);
  }
  await doc.destroy();
  return lines;
}

// 把一行排成文字：相隔較遠的片段之間用 │ 分隔，方便看出欄位
function lineText(line) {
  let text = "";
  let end = null;
  line.items.forEach((it) => {
    if (end !== null) text += it.x - end > 8 ? "  │  " : it.x - end > 1 ? " " : "";
    text += it.str;
    end = it.x + it.w;
  });
  return text.trim();
}

/* ---------- 解析消費明細 ---------- */

const DATE_RE = /^(\d{2,4})[/.-](\d{1,2})[/.-](\d{1,2})$/;
const SHORT_DATE_RE = /^(\d{1,2})[/.-](\d{1,2})$/;
const AMOUNT_RE = /^[-−]?\(?\$?[\d,]+(\.\d{1,2})?\)?[-−]?$/;

function toAd(year) {
  return year < 1000 ? year + 1911 : year; // 民國年轉西元
}

// 把一行切成片段：PDF 有時會把整行放在同一段，依兩個以上空白或日期切開
function tokens(line) {
  const out = [];
  line.items.forEach((it) => {
    const parts = it.str.split(/\s{2,}|(?<=\d{2,4}\/\d{1,2}\/\d{1,2})\s+/).filter((s) => s.trim());
    const charW = it.w / Math.max(1, it.str.length);
    let from = 0;
    parts.forEach((part) => {
      const at = it.str.indexOf(part, from);
      from = at + part.length;
      // estimated：位置是從整段文字推算的，不能用來對齊表頭欄位
      out.push({ str: part.trim(), x: it.x + at * charW, w: part.length * charW, estimated: parts.length > 1 });
    });
  });
  return out;
}

function isDate(str) {
  return DATE_RE.test(str) || SHORT_DATE_RE.test(str);
}

function isAmount(str) {
  return AMOUNT_RE.test(str) && /\d/.test(str) && !isDate(str);
}

function parseAmount(str) {
  const negative = /^[-−(]|[-−)]$/.test(str);
  const value = Number(str.replace(/[^\d.]/g, ""));
  return negative ? -value : value;
}

// 找表頭：同一行有日期欄和金額欄的名稱，記下各欄的 x 位置
function findHeader(lines) {
  for (const line of lines) {
    const text = line.items.map((it) => it.str).join("");
    if (!/(消費日|交易日|DATE)/i.test(text) || !/(金額|AMOUNT)/i.test(text)) continue;
    const center = (it) => it.x + it.w / 2;
    const pick = (re) => line.items.find((it) => re.test(it.str));
    const amount = pick(/台幣|臺幣|NT|新臺幣/i) || pick(/金額|AMOUNT/i);
    const card = pick(/末四碼|卡號|末4碼|CARD/i);
    return { page: line.page, y: line.y, amountX: amount && center(amount), cardX: card && center(card) };
  }
  return null;
}

// 帳單上的日期沒有年份時（例如 11/03），用帳單裡最晚的完整日期推算年份
function latestFullDate(lines) {
  let latest = null;
  lines.forEach((line) => line.items.forEach((it) => {
    it.str.split(/\s+/).forEach((s) => {
      const m = s.match(DATE_RE);
      if (!m) return;
      const d = new Date(toAd(Number(m[1])), Number(m[2]) - 1, Number(m[3]));
      if (!Number.isNaN(d.getTime()) && (!latest || d > latest)) latest = d;
    });
  }));
  return latest || new Date();
}

function toDateKey(str, latest) {
  let m = str.match(DATE_RE);
  let y, mo, d;
  if (m) {
    [y, mo, d] = [toAd(Number(m[1])), Number(m[2]), Number(m[3])];
  } else if ((m = str.match(SHORT_DATE_RE))) {
    [mo, d] = [Number(m[1]), Number(m[2])];
    y = latest.getFullYear();
    // 推算出來比帳單日期晚一個月以上，代表是去年的消費
    if (new Date(y, mo - 1, d) - latest > 31 * 86400000) y -= 1;
  } else {
    return null;
  }
  const date = new Date(y, mo - 1, d);
  if (date.getMonth() !== mo - 1) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function parseStatement(lines) {
  const header = findHeader(lines);
  const latest = latestFullDate(lines);
  const rows = [];
  lines.forEach((line) => {
    // 明細表頭以上（帳單摘要區）不是明細
    if (header && (line.page < header.page || (line.page === header.page && line.y >= header.y))) return;
    const toks = tokens(line);
    const dateIdx = toks.findIndex((t) => isDate(t.str));
    if (dateIdx === -1) return;
    let lastDateIdx = dateIdx;
    while (toks[lastDateIdx + 1] && isDate(toks[lastDateIdx + 1].str)) lastDateIdx++;

    const rest = toks.slice(lastDateIdx + 1);
    const numbers = rest.filter((t) => isAmount(t.str));
    if (!numbers.length) return;

    // 金額：有表頭時取最靠近「台幣金額」欄的數字，否則取說明後面第一個數字
    const near = (x) => (a, b) => Math.abs(a.x + a.w / 2 - x) - Math.abs(b.x + b.w / 2 - x);
    const byColumn = header?.amountX != null && !rest.some((t) => t.estimated);
    const amountTok = byColumn ? [...numbers].sort(near(header.amountX))[0] : numbers[0];
    const cardTok = byColumn && header.cardX != null
      ? numbers.filter((t) => /^\d{4}$/.test(t.str) && t !== amountTok).sort(near(header.cardX))[0]
      : numbers.find((t) => /^\d{4}$/.test(t.str) && t.x > amountTok.x);

    const merchant = rest
      .filter((t) => t.x < amountTok.x && !isAmount(t.str))
      .map((t) => t.str)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (!merchant || SUMMARY_PATTERN.test(merchant)) return;

    const amount = parseAmount(amountTok.str);
    const date = toDateKey(toks[dateIdx].str, latest);
    if (!date || !amount) return;

    const payment = amount < 0 && PAYMENT_PATTERN.test(merchant);
    rows.push({
      date,
      merchant,
      amount,
      card: cardTok?.str || "",
      type: payment ? "payment" : amount < 0 ? "refund" : "expense",
      category: amount < 0 ? "刷退" : categorize(merchant),
    });
  });
  return rows;
}

/* ---------- 對話視窗 ---------- */

function setStatus(text) {
  statementStatus.textContent = text;
}

function resetStatement() {
  pdfData = null;
  parsedRows = [];
  statementFile.value = "";
  passwordInput.value = "";
  passwordRow.hidden = true;
  statementResult.hidden = true;
  importBtnEl.disabled = true;
  importBtnEl.textContent = "匯入";
  setStatus("");
}

document.getElementById("statement-btn").addEventListener("click", () => {
  resetStatement();
  statementDialog.showModal();
});

statementDialog.querySelectorAll("[data-close]").forEach((btn) => {
  if (btn.classList.contains("icon-btn")) btn.innerHTML = icon("close");
  btn.addEventListener("click", () => statementDialog.close());
});
// 只能按匯入、取消或關閉鈕離開
statementDialog.addEventListener("keydown", (e) => {
  if (e.key === "Escape") e.preventDefault();
  // 在密碼欄按 Enter 是開檔，不是匯入
  if (e.key === "Enter" && e.target === passwordInput) {
    e.preventDefault();
    openStatement();
  }
});
statementDialog.addEventListener("cancel", (e) => e.preventDefault());
statementDialog.addEventListener("close", () => {
  pdfData = null;
  passwordInput.value = "";
});

statementFile.addEventListener("change", async () => {
  const file = statementFile.files[0];
  parsedRows = [];
  statementResult.hidden = true;
  importBtnEl.disabled = true;
  passwordRow.hidden = true;
  passwordInput.value = "";
  if (!file) return;
  pdfData = new Uint8Array(await file.arrayBuffer());
  openStatement();
});

document.getElementById("statement-open").addEventListener("click", openStatement);

async function openStatement() {
  if (!pdfData) return;
  const password = passwordRow.hidden ? undefined : passwordInput.value;
  setStatus("讀取中…");
  let lines;
  try {
    lines = await readPdfLines(pdfData, password);
  } catch (err) {
    if (err?.name === "PasswordException") {
      passwordRow.hidden = false;
      setStatus(err.code === 2 ? "密碼不正確，請再試一次。" : "這份帳單有密碼，請輸入密碼後按「開啟」。");
      passwordInput.select();
      passwordInput.focus();
      return;
    }
    setStatus(err?.message === "load" ? "無法載入 PDF 讀取工具，請確認網路連線後再試。" : "無法讀取這個 PDF。");
    return;
  }
  passwordInput.value = ""; // 開檔後就不留密碼
  passwordRow.hidden = true;

  const allText = lines.map(lineText).join("\n");
  statementText.textContent = allText || "（這個 PDF 沒有可讀的文字，可能是掃描的圖片）";
  if (!statementBank.value) {
    const bank = BANKS.find((b) => b.pattern.test(allText));
    if (bank) statementBank.value = bank.name;
  }
  parsedRows = markImported(parseStatement(lines));
  renderStatementRows();
  statementResult.hidden = false;
  showTab(parsedRows.length ? "rows" : "text");
}

// 已經匯入過的明細（同一天、同商店、同金額、同卡，依出現順序比對）不再勾選
function markImported(rows) {
  const existing = new Set(state.entries.map((e) => e.importKey).filter(Boolean));
  const seen = new Map();
  return rows.map((row) => {
    const base = [row.date, row.amount, merchantKey(row.merchant), row.card].join("|");
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    const importKey = `${base}#${n}`;
    const imported = existing.has(importKey);
    return { ...row, importKey, imported, checked: !imported && row.type !== "payment" };
  });
}

function renderStatementRows() {
  const counts = { expense: 0, refund: 0, payment: 0, imported: 0 };
  parsedRows.forEach((r) => (r.imported ? counts.imported++ : counts[r.type]++));

  const thead = document.createElement("thead");
  thead.innerHTML = "<tr><th></th><th>消費日</th><th>商店／說明</th><th class=\"num\">金額</th><th>卡號末四碼</th><th>類別</th></tr>";
  const tbody = document.createElement("tbody");
  if (!parsedRows.length) {
    const tr = document.createElement("tr");
    tr.innerHTML = '<td colspan="6" class="row-status">沒有找到消費明細，請到「讀出的文字」查看內容。</td>';
    tbody.append(tr);
  }

  const categories = KINDS.expense.categories;
  parsedRows.forEach((row) => {
    const tr = document.createElement("tr");
    const selectable = !row.imported && row.type !== "payment";
    if (!selectable) tr.className = "skipped";

    const checkCell = document.createElement("td");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = row.checked;
    check.disabled = !selectable;
    check.setAttribute("aria-label", `匯入 ${row.merchant}`);
    check.addEventListener("change", () => {
      row.checked = check.checked;
      syncImportButton();
    });
    checkCell.append(check);

    const [, m, d] = row.date.split("-").map(Number);
    const dateCell = document.createElement("td");
    dateCell.textContent = `${row.date.slice(0, 4)}/${m}/${d}`;
    const merchantCell = document.createElement("td");
    merchantCell.className = "merchant";
    merchantCell.textContent = row.merchant;
    const amountCell = document.createElement("td");
    amountCell.className = "num";
    amountCell.textContent = (row.amount < 0 ? "−" : "") + fmt(Math.abs(row.amount));
    const cardCell = document.createElement("td");
    cardCell.textContent = row.card;

    const categoryCell = document.createElement("td");
    if (row.imported) {
      categoryCell.innerHTML = '<span class="row-status">已匯入過</span>';
    } else if (row.type === "payment") {
      categoryCell.innerHTML = '<span class="row-status">繳卡費，不需匯入</span>';
    } else if (row.type === "refund") {
      categoryCell.innerHTML = '<span class="row-status">刷退，記為收入</span>';
    } else {
      const select = document.createElement("select");
      select.setAttribute("aria-label", `${row.merchant} 的類別`);
      select.append(...categories.map((c) => new Option(c, c)));
      select.value = row.category;
      select.addEventListener("change", () => {
        row.category = select.value;
        row.categoryChanged = true;
      });
      categoryCell.append(select);
    }

    tr.append(checkCell, dateCell, merchantCell, amountCell, cardCell, categoryCell);
    tbody.append(tr);
  });
  statementTable.replaceChildren(thead, tbody);

  const parts = [`讀到 ${parsedRows.length} 筆`];
  if (counts.payment) parts.push(`${counts.payment} 筆是繳卡費`);
  if (counts.imported) parts.push(`${counts.imported} 筆已匯入過`);
  setStatus(parts.join("，") + "。");
  syncImportButton();
}

function syncImportButton() {
  const n = parsedRows.filter((r) => r.checked).length;
  importBtnEl.disabled = n === 0;
  importBtnEl.textContent = n ? `匯入 ${n} 筆` : "匯入";
}

function showTab(tab) {
  document.querySelectorAll("#statement-tabs button").forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll(".statement-pane").forEach((pane) => (pane.hidden = pane.dataset.pane !== tab));
}

document.querySelectorAll("#statement-tabs button").forEach((btn) => {
  btn.addEventListener("click", () => showTab(btn.dataset.tab));
});

document.getElementById("statement-copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(statementText.textContent);
    setStatus("已複製。貼給別人之前，請先刪掉卡號、姓名、地址等個人資料。");
  } catch {
    setStatus("無法自動複製，請直接選取文字複製。");
  }
});

statementForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const rows = parsedRows.filter((r) => r.checked);
  if (!rows.length) return;
  const bank = statementBank.value && statementBank.value !== "其他" ? statementBank.value : "";
  const now = Date.now();
  rows.forEach((row, i) => {
    const refund = row.type === "refund";
    const entry = {
      id: newId(),
      createdAt: now + i,
      kind: refund ? "income" : "expense",
      date: row.date,
      amount: Math.abs(row.amount),
      category: row.category,
      merchant: row.merchant,
      importKey: row.importKey,
    };
    if (bank) entry.bank = bank;
    if (row.card) entry.card = row.card;
    state.entries.push(entry);
    // 匯入前改過類別的商店，記下來下次自動套用
    if (row.categoryChanged && !refund) state.merchantRules[merchantKey(row.merchant)] = row.category;
  });
  // 切到明細最多的月份
  const months = new Map();
  rows.forEach((r) => months.set(r.date.slice(0, 7), (months.get(r.date.slice(0, 7)) || 0) + 1));
  viewMonth = [...months].sort((a, b) => b[1] - a[1])[0][0];
  statementDialog.close();
  update();
});
