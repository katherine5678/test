/* 行事曆：在網頁上直接看、新增、修改、刪除多個 Google 帳號的行程。
   登入用 Google Identity Services（瀏覽器內的 OAuth，沒有自己的伺服器）；
   授權約一小時後過期，需要按「重新連線」。行程資料不會存進這個網站，每次都向 Google 讀取。 */

const STORAGE_KEY = "calendar";
const TOKEN_KEY = "calendar-tokens"; // sessionStorage：關掉分頁就清除
const THEME_KEY = "theme";
const SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly", // 讀取行事曆清單與所有行程
  "https://www.googleapis.com/auth/calendar.events", // 新增、修改、刪除行程
];
const API = "https://www.googleapis.com/calendar/v3";
const GIS_URL = "https://accounts.google.com/gsi/client";
const POLL_MS = 90 * 1000; // 頁面開著時每 90 秒更新一次
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const MAX_CHIPS = 3;

const ICON_PATHS = {
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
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

/* ---------- 資料 ---------- */

// clientId：Google Cloud 的 OAuth 用戶端 ID
// accounts：[{ email, label }]
// calendars：{ email: [{ id, name, color, writable, primary }] }（只存名稱與顏色，方便重新連線前顯示）
// visible：{ "email|calendarId": true/false }，沒設定時照 Google 的預設
function emptyState() {
  return { clientId: "", accounts: [], calendars: {}, visible: {}, lastCalendar: "" };
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved === "object") return { ...emptyState(), ...saved };
  } catch {}
  return emptyState();
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function loadTokens() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY));
    if (saved && typeof saved === "object") return saved;
  } catch {}
  return {};
}

function saveTokens() {
  try {
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
  } catch {}
}

let state = load();
let tokens = loadTokens(); // { email: { token, expiresAt } }
let events = []; // 目前月曆範圍內的行程
const today = () => dateKey(new Date());
let viewMonth = firstOfMonth(new Date());
let selected = today();
let lastRefresh = 0;
let refreshSeq = 0;

function hasToken(email) {
  const t = tokens[email];
  return !!t && t.expiresAt > Date.now() + 30 * 1000;
}

/* ---------- 日期 ---------- */

function pad(n) {
  return String(n).padStart(2, "0");
}

function dateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(key, n) {
  const d = parseDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

function firstOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function timeText(d) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function shortDate(d) {
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

// 月曆顯示的 6 週範圍：從 1 號那週的星期日開始
function gridRange() {
  const start = new Date(viewMonth);
  start.setDate(1 - start.getDay());
  const end = new Date(start);
  end.setDate(start.getDate() + 42);
  return { start, end };
}

/* ---------- Google 登入 ---------- */

let gisLoading = null;

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gisLoading ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_URL;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => {
      gisLoading = null;
      reject(new Error("無法載入 Google 登入，請確認網路連線。"));
    };
    document.head.append(script);
  });
  return gisLoading;
}

// 跳出 Google 視窗取得授權；email 有值時直接用那個帳號
async function requestToken(email, prompt) {
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: state.clientId,
      scope: SCOPES.join(" "),
      prompt,
      login_hint: email || undefined,
      hint: email || undefined,
      callback: (resp) => {
        if (resp.error) return reject(new Error(resp.error_description || resp.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(resp, ...SCOPES)) {
          return reject(new Error("需要勾選「查看及編輯行事曆」的權限才能使用。"));
        }
        resolve(resp);
      },
      error_callback: (err) => {
        reject(new Error(err?.type === "popup_closed" ? "已取消登入。" : "無法開啟 Google 登入視窗，請允許這個網站的彈出式視窗。"));
      },
    });
    client.requestAccessToken();
  });
}

function storeToken(email, resp) {
  tokens[email] = { token: resp.access_token, expiresAt: Date.now() + Number(resp.expires_in || 3600) * 1000 };
  saveTokens();
}

async function connectAccount() {
  if (!state.clientId) return openSettings();
  try {
    setStatus("等待 Google 登入…");
    const resp = await requestToken("", "select_account");
    // 主要行事曆的 ID 就是帳號的 email
    const list = await fetchCalendarList(resp.access_token);
    const primary = list.find((c) => c.primary);
    if (!primary) throw new Error("找不到這個帳號的主要行事曆。");
    const email = primary.id;
    storeToken(email, resp);
    if (!state.accounts.some((a) => a.email === email)) {
      const labels = ["私人", "工作"];
      state.accounts.push({ email, label: labels[state.accounts.length] || email.split("@")[0] });
    }
    state.calendars[email] = list;
    save();
    render();
    await refresh();
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function reconnect(email) {
  try {
    setStatus("等待 Google 登入…");
    const resp = await requestToken(email, "");
    const list = await fetchCalendarList(resp.access_token);
    const primary = list.find((c) => c.primary);
    if (primary && primary.id !== email) throw new Error(`登入的是 ${primary.id}，不是 ${email}。`);
    storeToken(email, resp);
    state.calendars[email] = list;
    save();
    render();
    await refresh();
  } catch (err) {
    setStatus(err.message, true);
  }
}

function disconnect(email) {
  const t = tokens[email];
  if (t && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t.token, () => {});
  delete tokens[email];
  saveTokens();
  state.accounts = state.accounts.filter((a) => a.email !== email);
  delete state.calendars[email];
  Object.keys(state.visible).forEach((k) => k.startsWith(`${email}|`) && delete state.visible[k]);
  if (state.lastCalendar.startsWith(`${email}|`)) state.lastCalendar = "";
  events = events.filter((e) => e.email !== email);
  save();
}

/* ---------- Google Calendar API ---------- */

class AuthError extends Error {}

async function request(token, path, { method = "GET", query, body } = {}) {
  const url = new URL(API + path);
  Object.entries(query || {}).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) throw new AuthError("授權已過期");
  if (!res.ok) {
    let message = "";
    try {
      message = (await res.json()).error?.message || "";
    } catch {}
    if (res.status === 403 && /access|permission|forbidden/i.test(message)) message = "沒有修改這個行程的權限。";
    throw new Error(message || `Google 回應錯誤（${res.status}）`);
  }
  return res.status === 204 ? null : res.json();
}

async function api(email, path, options) {
  if (!hasToken(email)) throw new AuthError(email);
  try {
    return await request(tokens[email].token, path, options);
  } catch (err) {
    if (err instanceof AuthError) {
      delete tokens[email];
      saveTokens();
    }
    throw err;
  }
}

async function fetchCalendarList(token) {
  const data = await request(token, "/users/me/calendarList", { query: { maxResults: "250" } });
  return (data.items || [])
    .filter((c) => !c.deleted && !c.hidden)
    .map((c) => ({
      id: c.id,
      name: c.summaryOverride || c.summary || c.id,
      color: c.backgroundColor || "#9b8ce0",
      writable: c.accessRole === "owner" || c.accessRole === "writer",
      primary: !!c.primary,
      selected: c.selected !== false,
    }))
    .sort((a, b) => b.primary - a.primary);
}

const calPath = (calId) => `/calendars/${encodeURIComponent(calId)}`;

async function fetchEvents(email, cal, start, end) {
  const items = [];
  let pageToken = "";
  do {
    const query = {
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "2500",
    };
    if (pageToken) query.pageToken = pageToken;
    const data = await api(email, `${calPath(cal.id)}/events`, { query });
    items.push(...(data.items || []));
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return items.map((ev) => parseEvent(email, cal, ev)).filter(Boolean);
}

function parseEvent(email, cal, ev) {
  if (ev.status === "cancelled" || !ev.start) return null;
  const allDay = !!ev.start.date;
  const start = allDay ? parseDate(ev.start.date) : new Date(ev.start.dateTime);
  const end = allDay ? parseDate(ev.end?.date || addDays(ev.start.date, 1)) : new Date(ev.end?.dateTime || ev.start.dateTime);
  // 別人邀請的行程（自己不是主辦人）不能改內容
  const organizerOk = !ev.organizer || ev.organizer.self || ev.guestsCanModify;
  return {
    key: `${email}|${cal.id}|${ev.id}`,
    email,
    calId: cal.id,
    calName: cal.name,
    color: ev.backgroundColor || cal.color,
    id: ev.id,
    summary: ev.summary || "（無標題）",
    location: ev.location || "",
    description: ev.description || "",
    htmlLink: ev.htmlLink || "",
    recurring: !!ev.recurringEventId,
    allDay,
    start,
    end,
    writable: cal.writable && organizerOk,
  };
}

/* ---------- 更新 ---------- */

function isVisible(email, cal) {
  const key = `${email}|${cal.id}`;
  return Object.hasOwn(state.visible, key) ? state.visible[key] : cal.selected;
}

async function refresh() {
  const seq = ++refreshSeq;
  const { start, end } = gridRange();
  const connected = state.accounts.filter((a) => hasToken(a.email));
  if (!connected.length) {
    render();
    if (state.accounts.length) setStatus("授權已過期，請按「重新連線」。", true);
    return;
  }
  setStatus("更新中…");
  const errors = [];
  const results = await Promise.all(connected.map(async ({ email }) => {
    try {
      const list = await fetchCalendarList(tokens[email].token);
      state.calendars[email] = list;
      const perCal = await Promise.all(list.filter((c) => isVisible(email, c)).map((c) => fetchEvents(email, c, start, end)));
      return perCal.flat();
    } catch (err) {
      if (err instanceof AuthError) {
        delete tokens[email];
        saveTokens();
      } else {
        errors.push(err.message);
      }
      // 這個帳號失敗時保留原本的行程
      return events.filter((e) => e.email === email);
    }
  }));
  if (seq !== refreshSeq) return; // 已經有更新的請求
  // 授權過期的帳號：保留上次讀到的行程，重新連線後再更新
  const connectedEmails = new Set(connected.map((a) => a.email));
  const stale = events.filter((e) => !connectedEmails.has(e.email));
  events = [...results.flat(), ...stale];
  lastRefresh = Date.now();
  save();
  render();
  const expired = state.accounts.filter((a) => !hasToken(a.email));
  if (errors.length) setStatus(`更新失敗：${errors[0]}`, true);
  else if (expired.length) setStatus(`${expired.map((a) => a.label).join("、")}的授權已過期，請按「重新連線」。`, true);
  else setStatus(`已更新 ${timeText(new Date())}`);
}

const statusEl = document.getElementById("sync-status");

function setStatus(text, error = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", error);
}

setInterval(() => {
  if (document.visibilityState === "visible" && state.accounts.some((a) => hasToken(a.email))) refresh();
  else render(); // 授權到期時更新「重新連線」按鈕
}, POLL_MS);

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && Date.now() - lastRefresh > 20 * 1000) refresh();
});

/* ---------- 畫面 ---------- */

const setupEl = document.getElementById("cal-setup");
const calEl = document.getElementById("cal");
const accountListEl = document.getElementById("account-list");
const gridEl = document.getElementById("grid");
const dayEventsEl = document.getElementById("day-events");

function render() {
  const ready = location.protocol !== "file:" && state.clientId && state.accounts.length;
  setupEl.hidden = !!ready;
  calEl.hidden = !ready;
  if (!ready) return renderSetup();
  renderAccounts();
  renderGrid();
  renderDay();
}

function renderSetup() {
  const text = document.getElementById("setup-text");
  const btn = document.getElementById("setup-btn");
  btn.hidden = false;
  if (location.protocol === "file:") {
    text.textContent = "Google 登入不支援直接開啟的檔案，請用 GitHub Pages 的網址開啟這個頁面。";
    btn.hidden = true;
  } else if (!state.clientId) {
    text.textContent = "先在 Google Cloud 建立 OAuth 用戶端 ID，再按「開始設定」貼上。";
    btn.textContent = "開始設定";
  } else {
    text.textContent = "登入要顯示的 Google 帳號，之後可以再連結其他帳號。";
    btn.textContent = "連結 Google 帳號";
  }
}

document.getElementById("setup-btn").addEventListener("click", () => {
  if (!state.clientId) openSettings();
  else connectAccount();
});

function renderAccounts() {
  accountListEl.replaceChildren(...state.accounts.map((account) => {
    const connected = hasToken(account.email);
    const box = document.createElement("section");
    box.className = "account" + (connected ? "" : " expired");

    const head = document.createElement("div");
    head.className = "account-head";
    const name = document.createElement("div");
    name.innerHTML = "<strong></strong><span class=\"account-email\"></span>";
    name.querySelector("strong").textContent = account.label;
    name.querySelector(".account-email").textContent = account.email;
    head.append(name);
    if (!connected) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn reconnect";
      btn.textContent = "重新連線";
      btn.addEventListener("click", () => reconnect(account.email));
      head.append(btn);
    }

    const list = document.createElement("ul");
    list.className = "cal-list";
    (state.calendars[account.email] || []).forEach((cal) => {
      const li = document.createElement("li");
      const label = document.createElement("label");
      label.style.setProperty("--cal-color", cal.color);
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = isVisible(account.email, cal);
      check.addEventListener("change", () => {
        state.visible[`${account.email}|${cal.id}`] = check.checked;
        save();
        if (check.checked) refresh();
        else {
          events = events.filter((e) => !(e.email === account.email && e.calId === cal.id));
          render();
        }
      });
      const span = document.createElement("span");
      span.textContent = cal.primary ? account.label : cal.name;
      span.title = cal.name;
      label.append(check, span);
      li.append(label);
      list.append(li);
    });

    box.append(head, list);
    return box;
  }));
}

// 行程是否在某一天（全天行程的結束日不含當天）
function eventsOn(key) {
  const dayStart = parseDate(key);
  const dayEnd = parseDate(addDays(key, 1));
  return events
    .filter((e) => e.start < dayEnd && (e.end > dayStart || (+e.end === +e.start && e.start >= dayStart)))
    .sort((a, b) => b.allDay - a.allDay || a.start - b.start || a.summary.localeCompare(b.summary));
}

function renderGrid() {
  document.getElementById("month-label").textContent = `${viewMonth.getFullYear()} 年 ${viewMonth.getMonth() + 1} 月`;
  const { start } = gridRange();
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = dateKey(d);
    const dayEvents = eventsOn(key);

    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "cell";
    if (d.getMonth() !== viewMonth.getMonth()) cell.classList.add("other-month");
    if (key === today()) cell.classList.add("today");
    if (key === selected) cell.classList.add("selected");
    cell.setAttribute("aria-label", `${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEKDAYS[d.getDay()]}），${dayEvents.length ? `${dayEvents.length} 個行程` : "沒有行程"}`);
    cell.setAttribute("aria-pressed", String(key === selected));

    const num = document.createElement("span");
    num.className = "cell-num";
    num.textContent = d.getDate();
    cell.append(num);

    dayEvents.slice(0, MAX_CHIPS).forEach((e) => {
      const chip = document.createElement("span");
      chip.className = "chip-event " + (e.allDay ? "all-day" : "timed");
      chip.style.setProperty("--ev", e.color);
      chip.textContent = e.allDay ? e.summary : `${timeText(e.start)} ${e.summary}`;
      cell.append(chip);
    });
    if (dayEvents.length > MAX_CHIPS) {
      const more = document.createElement("span");
      more.className = "more";
      more.textContent = `還有 ${dayEvents.length - MAX_CHIPS} 個`;
      cell.append(more);
    }

    cell.addEventListener("click", () => {
      selected = key;
      renderGrid();
      renderDay();
    });
    cell.addEventListener("dblclick", () => openEventDialog(null, key));
    cells.push(cell);
  }
  gridEl.replaceChildren(...cells);
}

function accountLabel(email) {
  return state.accounts.find((a) => a.email === email)?.label || email;
}

function whenText(e, key) {
  if (e.allDay) {
    const last = parseDate(addDays(dateKey(e.end), -1));
    return +last > +e.start ? `${shortDate(e.start)}–${shortDate(last)} 全天` : "全天";
  }
  const sameDay = dateKey(e.start) === dateKey(e.end) || (+e.end === +parseDate(addDays(dateKey(e.start), 1)));
  if (sameDay) return `${timeText(e.start)}–${timeText(e.end)}`;
  const startText = dateKey(e.start) === key ? timeText(e.start) : `${shortDate(e.start)} ${timeText(e.start)}`;
  const endText = dateKey(e.end) === key ? timeText(e.end) : `${shortDate(e.end)} ${timeText(e.end)}`;
  return `${startText}–${endText}`;
}

function renderDay() {
  const d = parseDate(selected);
  const relative = selected === today() ? "今天・" : selected === addDays(today(), 1) ? "明天・" : "";
  document.getElementById("day-label").textContent = `${relative}${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEKDAYS[d.getDay()]}）`;
  const dayEvents = eventsOn(selected);
  if (!dayEvents.length) {
    const li = document.createElement("li");
    li.className = "day-empty";
    li.textContent = "沒有行程";
    dayEventsEl.replaceChildren(li);
    return;
  }
  dayEventsEl.replaceChildren(...dayEvents.map((e) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "day-event";
    btn.style.setProperty("--ev", e.color);
    btn.innerHTML = '<span class="bar"></span><span><strong></strong><small class="when"></small><small class="where"></small></span>';
    btn.querySelector("strong").textContent = e.summary;
    const calText = e.calId === e.email ? accountLabel(e.email) : `${accountLabel(e.email)}・${e.calName}`;
    btn.querySelector(".when").textContent = `${whenText(e, selected)}・${calText}`;
    const where = btn.querySelector(".where");
    if (e.location) where.textContent = e.location;
    else where.remove();
    btn.addEventListener("click", () => openEventDialog(e));
    li.append(btn);
    return li;
  }));
}

/* ---------- 月份切換 ---------- */

const prevBtn = document.getElementById("month-prev");
const nextBtn = document.getElementById("month-next");
prevBtn.innerHTML = icon("left");
nextBtn.innerHTML = icon("right");

function changeMonth(delta) {
  viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + delta, 1);
  selected = dateKey(viewMonth);
  if (dateKey(firstOfMonth(new Date())) === selected) selected = today();
  events = [];
  render();
  refresh();
}

prevBtn.addEventListener("click", () => changeMonth(-1));
nextBtn.addEventListener("click", () => changeMonth(1));
document.getElementById("today-btn").addEventListener("click", () => {
  const sameMonth = +firstOfMonth(new Date()) === +viewMonth;
  viewMonth = firstOfMonth(new Date());
  selected = today();
  if (sameMonth) render();
  else {
    events = [];
    render();
    refresh();
  }
});

const refreshBtn = document.getElementById("refresh-btn");
refreshBtn.innerHTML = icon("refresh");
refreshBtn.addEventListener("click", () => refresh());

/* ---------- 新增／編輯行程 ---------- */

const eventDialog = document.getElementById("event-dialog");
const eventForm = document.getElementById("event-form");
const eventNote = document.getElementById("event-note");
const eventDelete = document.getElementById("event-delete");
const eventOpen = document.getElementById("event-open");
const eventSave = document.getElementById("event-save");
let editing = null; // 編輯中的行程（新增時為 null）

eventDelete.innerHTML = icon("trash");

// 可以寫入的行事曆（已連線的帳號），依帳號分組
function calendarOptions(select, current) {
  const groups = state.accounts.filter((a) => hasToken(a.email)).map((account) => {
    const group = document.createElement("optgroup");
    group.label = `${account.label}（${account.email}）`;
    (state.calendars[account.email] || [])
      .filter((c) => c.writable || `${account.email}|${c.id}` === current)
      .forEach((c) => group.append(new Option(c.primary ? account.label : c.name, `${account.email}|${c.id}`)));
    return group;
  }).filter((g) => g.children.length);
  select.replaceChildren(...groups);
}

function syncAllDay() {
  const allDay = eventForm.elements.allDay.checked;
  eventForm.querySelectorAll(".time-field").forEach((el) => (el.hidden = allDay));
  eventForm.elements.startTime.required = !allDay;
  eventForm.elements.endTime.required = !allDay;
}

eventForm.elements.allDay.addEventListener("change", syncAllDay);

// 改開始日期時，結束日期跟著移動同樣的天數
let lastStartDate = "";
eventForm.elements.startDate.addEventListener("change", () => {
  const f = eventForm.elements;
  if (lastStartDate && f.endDate.value && f.startDate.value) {
    const diff = Math.round((parseDate(f.startDate.value) - parseDate(lastStartDate)) / 86400000);
    f.endDate.value = addDays(f.endDate.value, diff);
  }
  lastStartDate = f.startDate.value;
});

function openEventDialog(e, key = selected) {
  editing = e;
  const f = eventForm.elements;
  const readOnly = !!e && (!e.writable || !hasToken(e.email));
  const current = e ? `${e.email}|${e.calId}` : "";

  calendarOptions(f.calendar, current);
  if (!f.calendar.options.length) {
    setStatus("目前沒有已連線的帳號，請先按「重新連線」。", true);
    return;
  }

  document.getElementById("event-title").textContent = e ? (readOnly ? "行程" : "編輯行程") : "新增行程";
  f.summary.value = e?.summary || "";
  f.location.value = e?.location || "";
  f.description.value = e?.description || "";
  f.calendar.value = current || (state.lastCalendar && [...f.calendar.options].some((o) => o.value === state.lastCalendar) ? state.lastCalendar : f.calendar.options[0].value);

  if (e) {
    f.allDay.checked = e.allDay;
    f.startDate.value = dateKey(e.start);
    f.endDate.value = e.allDay ? addDays(dateKey(e.end), -1) : dateKey(e.end);
    f.startTime.value = e.allDay ? "09:00" : timeText(e.start);
    f.endTime.value = e.allDay ? "10:00" : timeText(e.end);
  } else {
    // 新增：預設下一個整點開始，一小時
    const now = new Date();
    const hour = key === today() ? Math.min(now.getHours() + 1, 23) : 9;
    f.allDay.checked = false;
    f.startDate.value = key;
    f.endDate.value = key;
    f.startTime.value = `${pad(hour)}:00`;
    f.endTime.value = `${pad(Math.min(hour + 1, 23))}:${hour === 23 ? "59" : "00"}`;
  }
  lastStartDate = f.startDate.value;
  syncAllDay();

  [f.summary, f.location, f.description, f.startDate, f.endDate, f.startTime, f.endTime].forEach((el) => (el.readOnly = readOnly));
  f.allDay.disabled = readOnly;
  // 重複行程的單次行程不能換到別的行事曆
  f.calendar.disabled = readOnly || (!!e && e.recurring);

  const notes = [];
  if (e && !hasToken(e.email)) notes.push("這個帳號的授權已過期，重新連線後才能修改。");
  else if (e && !e.writable) notes.push("這個行程是唯讀的（別人邀請的或唯讀行事曆）。");
  if (e?.recurring && !readOnly) notes.push("這是重複行程，這裡只會修改這一次。");
  eventNote.textContent = notes.join(" ");

  eventDelete.hidden = !e || readOnly;
  eventSave.hidden = readOnly;
  eventSave.disabled = false;
  eventOpen.hidden = !e?.htmlLink;
  if (e?.htmlLink) eventOpen.href = e.htmlLink;

  eventDialog.showModal();
  if (!readOnly) f.summary.focus();
}

document.getElementById("new-event").addEventListener("click", () => openEventDialog(null, selected));

function eventBody() {
  const f = eventForm.elements;
  const body = {
    summary: f.summary.value.trim(),
    location: f.location.value.trim(),
    description: f.description.value.trim(),
  };
  if (f.allDay.checked) {
    if (f.endDate.value < f.startDate.value) throw new Error("結束日期不能早於開始日期。");
    body.start = { date: f.startDate.value };
    body.end = { date: addDays(f.endDate.value, 1) }; // Google 的全天行程結束日不含當天
  } else {
    const start = `${f.startDate.value}T${f.startTime.value}:00`;
    const end = `${f.endDate.value}T${f.endTime.value}:00`;
    if (end <= start) throw new Error("結束時間要晚於開始時間。");
    body.start = { dateTime: start, timeZone: TIME_ZONE };
    body.end = { dateTime: end, timeZone: TIME_ZONE };
  }
  return body;
}

eventForm.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const f = eventForm.elements;
  let body;
  try {
    body = eventBody();
  } catch (err) {
    eventNote.textContent = err.message;
    return;
  }
  const [email, ...rest] = f.calendar.value.split("|");
  const calId = rest.join("|");
  eventSave.disabled = true;
  eventNote.textContent = "儲存中…";
  try {
    if (!editing) {
      await api(email, `${calPath(calId)}/events`, { method: "POST", body });
    } else if (editing.email === email) {
      let fromCal = editing.calId;
      if (fromCal !== calId) {
        await api(email, `${calPath(fromCal)}/events/${encodeURIComponent(editing.id)}/move`, { method: "POST", query: { destination: calId } });
        fromCal = calId;
      }
      await api(email, `${calPath(fromCal)}/events/${encodeURIComponent(editing.id)}`, { method: "PATCH", body });
    } else {
      // 換到另一個帳號：在新帳號建立，再刪除原本的
      await api(email, `${calPath(calId)}/events`, { method: "POST", body });
      await api(editing.email, `${calPath(editing.calId)}/events/${encodeURIComponent(editing.id)}`, { method: "DELETE" });
    }
    state.lastCalendar = f.calendar.value;
    save();
    selected = f.startDate.value;
    const month = firstOfMonth(parseDate(selected));
    if (+month !== +viewMonth) {
      viewMonth = month;
      events = [];
    }
    eventDialog.close();
    await refresh();
  } catch (err) {
    eventSave.disabled = false;
    eventNote.textContent = err instanceof AuthError ? "授權已過期，請關閉視窗後按「重新連線」。" : `儲存失敗：${err.message}`;
    if (err instanceof AuthError) render();
  }
});

eventDelete.addEventListener("click", async () => {
  const e = editing;
  if (!e) return;
  const what = e.recurring ? `「${e.summary}」這一次的行程` : `「${e.summary}」`;
  if (!confirm(`確定要從 Google 行事曆刪除${what}嗎？`)) return;
  eventDelete.disabled = true;
  try {
    await api(e.email, `${calPath(e.calId)}/events/${encodeURIComponent(e.id)}`, { method: "DELETE" });
    eventDialog.close();
    await refresh();
  } catch (err) {
    eventNote.textContent = `刪除失敗：${err.message}`;
  } finally {
    eventDelete.disabled = false;
  }
});

eventDialog.addEventListener("close", () => (editing = null));

/* ---------- 設定 ---------- */

const settingsDialog = document.getElementById("settings-dialog");
const settingsForm = document.getElementById("settings-form");
const settingsAccounts = document.getElementById("settings-accounts");
const settingsBtn = document.getElementById("settings-btn");
settingsBtn.innerHTML = icon("settings");
let removedAccounts = [];

function openSettings() {
  removedAccounts = [];
  settingsForm.elements.clientId.value = state.clientId;
  renderSettingsAccounts(state.accounts.map((a) => ({ ...a })));
  settingsDialog.showModal();
}

function renderSettingsAccounts(list) {
  settingsAccounts.replaceChildren(...list.map((account) => {
    const row = document.createElement("div");
    row.className = "settings-account";
    row.dataset.email = account.email;
    const label = document.createElement("input");
    label.type = "text";
    label.maxLength = 20;
    label.value = account.label;
    label.setAttribute("aria-label", `${account.email} 的名稱`);
    const email = document.createElement("span");
    email.className = "email";
    email.textContent = account.email;
    const remove = iconButton("trash", "取消連結", () => {
      if (!confirm(`要取消連結 ${account.email} 嗎？（不會刪除 Google 上的任何行程）`)) return;
      removedAccounts.push(account.email);
      row.remove();
    });
    row.append(label, email, remove);
    return row;
  }));
}

settingsBtn.addEventListener("click", openSettings);
document.getElementById("add-account").addEventListener("click", connectAccount);

settingsForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const clientId = settingsForm.elements.clientId.value.trim();
  if (clientId && !/\.apps\.googleusercontent\.com$/.test(clientId)) {
    alert("用戶端 ID 應該以 .apps.googleusercontent.com 結尾。");
    return;
  }
  removedAccounts.forEach(disconnect);
  settingsAccounts.querySelectorAll(".settings-account").forEach((row) => {
    const account = state.accounts.find((a) => a.email === row.dataset.email);
    const label = row.querySelector("input").value.trim();
    if (account) account.label = label || account.email;
  });
  if (clientId !== state.clientId) {
    // 換了用戶端 ID，原本的授權不能用了
    tokens = {};
    saveTokens();
  }
  state.clientId = clientId;
  save();
  settingsDialog.close();
  render();
  if (state.clientId && !state.accounts.length) connectAccount();
  else refresh();
});

// 對話視窗：只能按儲存、取消或關閉鈕離開
[eventDialog, settingsDialog].forEach((dialog) => {
  dialog.querySelectorAll("[data-close]").forEach((btn) => {
    if (btn.classList.contains("icon-btn")) btn.innerHTML = icon("close");
    btn.addEventListener("click", () => dialog.close());
  });
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.preventDefault();
  });
  dialog.addEventListener("cancel", (e) => e.preventDefault());
});

/* ---------- 備忘錄 ---------- */

// 打字後自動儲存在這個瀏覽器；其他分頁改了也會同步過來
const MEMO_KEY = "calendar-memo";
const memoEl = document.getElementById("memo");
let memoTimer = null;

function loadMemo() {
  try {
    memoEl.value = localStorage.getItem(MEMO_KEY) || "";
  } catch {}
}

function saveMemo() {
  clearTimeout(memoTimer);
  memoTimer = null;
  try {
    localStorage.setItem(MEMO_KEY, memoEl.value);
  } catch {}
}

memoEl.addEventListener("input", () => {
  clearTimeout(memoTimer);
  memoTimer = setTimeout(saveMemo, 400);
});
memoEl.addEventListener("blur", () => memoTimer && saveMemo());
window.addEventListener("pagehide", () => memoTimer && saveMemo());
window.addEventListener("storage", (e) => {
  if (e.key === MEMO_KEY && document.activeElement !== memoEl) loadMemo();
});
// 返回上一頁時瀏覽器可能還原舊內容，重新從儲存的資料載入
window.addEventListener("pageshow", () => !memoTimer && loadMemo());

loadMemo();

/* ---------- 深色模式 ---------- */

const themeToggle = document.getElementById("theme-toggle");
const themeLabel = document.getElementById("theme-label");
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
refresh();
