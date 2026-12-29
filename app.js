const IN_CATS = ["Lương", "Bán hàng", "Được cho", "Thu khác"];
const OUT_CATS = ["Ăn uống", "Đi lại", "Nhà cửa", "Mua sắm", "Hóa đơn", "Chi khác"];
const FLEXIBLE = ["Ăn uống", "Đi lại", "Mua sắm", "Chi khác"];
const KEY = "thu-chi-doc-lap";

const $ = (id) => document.getElementById(id);

function pad(n) {
  return String(n).padStart(2, "0");
}
function monthKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function todayIso() {
  const d = new Date();
  return `${monthKey(d)}-${pad(d.getDate())}`;
}
function currentMonth() {
  return monthKey(new Date());
}
function shiftMonth(key, delta) {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, (m || 1) - 1 + delta, 1));
}
function monthLabel(key) {
  const [y, m] = key.split("-");
  return `Tháng ${Number(m)} năm ${y}`;
}
function shortDate(value) {
  const [y, m, d] = value.split("-");
  const core = `${Number(d)} thg ${Number(m)}`;
  return y === String(new Date().getFullYear()) ? core : `${core} ${y}`;
}
function formatVnd(value) {
  const rounded = Math.round(value);
  const abs = new Intl.NumberFormat("vi-VN").format(Math.abs(rounded));
  return `${rounded < 0 ? "−" : ""}${abs} ₫`;
}
function digitsToNumber(raw) {
  const digits = String(raw).replace(/\D/g, "");
  return digits ? Number(digits) : 0;
}
function formatDigits(raw) {
  const digits = String(raw).replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (!digits) return "";
  return new Intl.NumberFormat("vi-VN").format(Number(digits));
}
function uid() {
  return `e-${crypto.randomUUID().slice(0, 8)}`;
}
function cats(kind) {
  return kind === "in" ? IN_CATS : OUT_CATS;
}
function esc(value) {
  const names = { "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "apos" };
  return String(value).replace(/[&<>"']/g, (ch) => "&" + names[ch] + ";");
}

function readPlan(raw) {
  const limits = {};
  for (const name of OUT_CATS) {
    const value = Math.round(Number(raw.limits && raw.limits[name]));
    if (value > 0) limits[name] = value;
  }
  return { goal: Math.max(0, Math.round(Number(raw.goal)) || 0), limits };
}

// Always opens on the current month, so a new entry is not filed under an old month by mistake.
function load() {
  const empty = { entries: [], month: currentMonth(), goal: 0, limits: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw || !Array.isArray(raw.entries)) return empty;
    return { ...empty, entries: raw.entries, ...readPlan(raw) };
  } catch {
    return empty;
  }
}

const state = load();
let view = "book";
let filter = "all";
let query = "";
let draft = null;

function snapshot() {
  return JSON.stringify({ entries: state.entries, month: state.month, goal: state.goal, limits: state.limits });
}
function persist() {
  localStorage.setItem(KEY, snapshot());
}

function monthEntries(month = state.month) {
  return state.entries.filter((entry) => entry.date.startsWith(month));
}
function sum(entries, kind) {
  return entries.reduce((total, entry) => (entry.kind === kind ? total + entry.amount : total), 0);
}
function byCategory(entries, kind) {
  const map = new Map();
  for (const entry of entries) {
    if (entry.kind !== kind) continue;
    map.set(entry.category, (map.get(entry.category) || 0) + entry.amount);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function render() {
  const inHistory = view === "history";
  $("month").textContent = inHistory ? `Năm ${state.month.slice(0, 4)}` : monthLabel(state.month);
  $("prev").setAttribute("aria-label", inHistory ? "Năm trước" : "Tháng trước");
  $("next").setAttribute("aria-label", inHistory ? "Năm sau" : "Tháng sau");
  for (const name of ["book", "history", "save"]) $(`view-${name}`).classList.toggle("hidden", name !== view);
  $("views").querySelectorAll("button").forEach((button) => {
    button.classList.toggle("on", button.dataset.view === view);
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  });
  if (view === "history") renderHistory();
  else if (view === "save") renderSave();
  else renderBook();
}

function setView(next) {
  view = next;
  render();
  window.scrollTo(0, 0);
}

function renderHistory() {
  const year = state.month.slice(0, 4);
  const months = [];
  for (let m = 12; m >= 1; m -= 1) {
    const key = `${year}-${pad(m)}`;
    const rows = monthEntries(key);
    if (rows.length) months.push({ key, m, income: sum(rows, "in"), expense: sum(rows, "out") });
  }
  const income = months.reduce((total, item) => total + item.income, 0);
  const expense = months.reduce((total, item) => total + item.expense, 0);
  $("year-left").textContent = formatVnd(income - expense);
  $("year-left").className = `left ${income >= expense ? "up" : "down"}`;
  $("year-income").textContent = formatVnd(income);
  $("year-expense").textContent = formatVnd(expense);
  $("year-average").textContent = months.length
    ? `Trung bình mỗi tháng chi ${formatVnd(expense / months.length)}, tính trên ${months.length} tháng có ghi sổ.`
    : "";
  const top = Math.max(1, ...months.map((item) => Math.max(item.income, item.expense)));
  const bar = (name, amount, tone) =>
    `<span class="bar-row"><span class="bar-meta"><span>${name}</span><span>${esc(formatVnd(amount))}</span></span><span class="track"><span class="fill ${tone}" style="width:${Math.round((amount / top) * 100)}%"></span></span></span>`;
  $("months").innerHTML = months.length
    ? months
        .map(({ key, m, income: got, expense: spent }) => {
          const before = sum(monthEntries(shiftMonth(key, -1)), "out");
          const change = spent - before;
          const note =
            key === currentMonth()
              ? "Tháng này chưa hết."
              : before > 0 && change !== 0
                ? `Chi ${change > 0 ? "nhiều" : "ít"} hơn tháng trước ${formatVnd(Math.abs(change))}.`
                : "";
          return `<button type="button" class="month-row" data-month="${key}">
            <span class="month-head"><span>Tháng ${m}</span><span class="money ${got >= spent ? "up" : "down"}">${esc(formatVnd(got - spent))}</span></span>
            ${bar("Thu", got, "up")}${bar("Chi", spent, "down")}
            ${note ? `<span class="hint">${esc(note)}</span>` : ""}
          </button>`;
        })
        .join("")
    : `<p class="blank gap">Năm ${esc(year)} chưa có khoản nào.</p>`;
}

function goalText(income, expense) {
  const saved = income - expense;
  if (!state.goal) return "Đặt mục tiêu để biết mỗi ngày nên chi tối đa bao nhiêu.";
  if (state.month !== currentMonth()) {
    return saved >= state.goal
      ? `Đạt mục tiêu ${formatVnd(state.goal)}.`
      : `Còn thiếu ${formatVnd(state.goal - saved)} so với mục tiêu.`;
  }
  if (!income) return "Ghi khoản thu của tháng này để tính mức chi mỗi ngày.";
  const now = new Date();
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
  const room = saved - state.goal;
  if (room < 0) return `Đang thiếu ${formatVnd(-room)} so với mục tiêu ${formatVnd(state.goal)}.`;
  return `Còn ${days} ngày tính cả hôm nay. Mỗi ngày chi tối đa ${formatVnd(Math.floor(room / days / 1000) * 1000)} thì đạt mục tiêu.`;
}

function makeTips(rows, income, expense) {
  if (!rows.length) return ["Tháng này chưa có khoản nào nên chưa có gợi ý."];
  const list = [];
  const spent = new Map(byCategory(rows, "out"));
  if (expense > income && income > 0) list.push(`Tháng này chi nhiều hơn thu ${formatVnd(expense - income)}.`);
  for (const name of OUT_CATS) {
    const limit = state.limits[name];
    const used = spent.get(name) || 0;
    if (!limit) continue;
    if (used > limit) list.push(`${name} đã chi vượt ${formatVnd(used - limit)} so với hạn mức.`);
    else if (used >= limit * 0.8) list.push(`${name} đã dùng ${Math.floor((used / limit) * 100)}% hạn mức, còn ${formatVnd(limit - used)}.`);
  }
  const past = [1, 2, 3].map((n) => monthEntries(shiftMonth(state.month, -n))).filter((items) => sum(items, "out") > 0);
  if (past.length) {
    [...spent]
      .map(([name, amount]) => {
        const usual = past.reduce((total, items) => total + sum(items.filter((item) => item.category === name), "out"), 0) / past.length;
        return { name, usual, more: amount - usual };
      })
      .filter((item) => item.usual > 0 && item.more >= Math.max(50000, item.usual * 0.2))
      .sort((a, b) => b.more - a.more)
      .slice(0, 2)
      .forEach((item) => list.push(`${item.name} cao hơn ${formatVnd(item.more)} so với trung bình ${past.length} tháng trước.`));
  }
  const flexible = [...spent].find(([name]) => FLEXIBLE.includes(name));
  const cut = flexible ? Math.floor(flexible[1] / 10000) * 1000 : 0;
  if (cut >= 10000) {
    list.push(`Nếu tháng nào cũng bớt 10% khoản ${flexible[0]}, bạn dư thêm khoảng ${formatVnd(cut)} mỗi tháng, ${formatVnd(cut * 12)} mỗi năm.`);
  }
  const small = rows.filter((entry) => entry.kind === "out" && entry.amount < 50000);
  if (small.length >= 5) list.push(`${small.length} khoản nhỏ dưới 50.000 ₫ cộng lại là ${formatVnd(sum(small, "out"))}.`);
  if (income > expense) list.push(`Bạn đang giữ lại ${Math.floor(((income - expense) / income) * 100)}% số tiền thu trong tháng.`);
  return list.length ? list : ["Chưa thấy khoản nào bất thường trong tháng này."];
}

function fillInput(input, amount) {
  if (document.activeElement !== input) input.value = amount ? formatDigits(String(amount)) : "";
}

function renderSave() {
  const rows = monthEntries();
  const income = sum(rows, "in");
  const expense = sum(rows, "out");
  const saved = income - expense;
  $("saved").textContent = formatVnd(saved);
  $("saved").className = `left ${saved >= 0 ? "up" : "down"}`;
  $("goal-track").classList.toggle("hidden", !state.goal);
  $("goal-fill").style.width = state.goal ? `${Math.min(100, Math.max(0, (saved / state.goal) * 100))}%` : "0";
  $("goal-text").textContent = goalText(income, expense);
  fillInput($("goal"), state.goal);
  $("tips").innerHTML = makeTips(rows, income, expense).map((tip) => `<li>${esc(tip)}</li>`).join("");
  $("limits").querySelectorAll(".limit").forEach((box) => {
    const name = box.dataset.cat;
    const limit = state.limits[name] || 0;
    const used = sum(rows.filter((entry) => entry.category === name), "out");
    fillInput(box.querySelector("input"), limit);
    box.querySelector(".track").classList.toggle("hidden", !limit);
    box.querySelector(".fill").className = `fill ${used > limit ? "down" : "up"}`;
    box.querySelector(".fill").style.width = limit ? `${Math.min(100, (used / limit) * 100)}%` : "0";
    const hint = box.querySelector(".hint");
    hint.classList.toggle("over", limit > 0 && used > limit);
    hint.textContent = !limit
      ? `Đã chi ${formatVnd(used)}`
      : used > limit
        ? `Đã chi ${formatVnd(used)}, vượt ${formatVnd(used - limit)}`
        : `Đã chi ${formatVnd(used)}, còn ${formatVnd(limit - used)}`;
  });
}

function renderBook() {
  const rows = monthEntries();
  const income = sum(rows, "in");
  const expense = sum(rows, "out");
  const left = income - expense;
  const leftEl = $("left");
  leftEl.textContent = formatVnd(left);
  leftEl.className = `left ${left >= 0 ? "up" : "down"}`;
  $("income").textContent = formatVnd(income);
  $("expense").textContent = formatVnd(expense);
  $("groups").innerHTML =
    rows.length === 0
      ? ""
      : card("Thu theo nhóm", byCategory(rows, "in"), income, "up") +
        card("Chi theo nhóm", byCategory(rows, "out"), expense, "down");

  const needle = query.trim().toLowerCase();
  const visible = rows
    .filter((entry) => filter === "all" || entry.kind === filter)
    .filter((entry) => !needle || `${entry.category} ${entry.note}`.toLowerCase().includes(needle))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  const groups = new Map();
  for (const entry of visible) {
    const list = groups.get(entry.date) || [];
    list.push(entry);
    groups.set(entry.date, list);
  }
  if (groups.size === 0) {
    $("list").innerHTML = `<p class="blank">${
      rows.length === 0 ? "Tháng này chưa có khoản nào. Ghi thu hoặc ghi chi ở dưới." : "Không có khoản khớp bộ lọc."
    }</p>`;
  } else {
    $("list").innerHTML = [...groups.entries()]
      .map(
        ([date, items]) => `<div class="day"><p>${esc(shortDate(date))}</p><div>${items
          .map(
            (entry) => `<button type="button" class="row" data-id="${esc(entry.id)}">
              <span class="grow"><span class="name">${esc(entry.category)}</span>${
                entry.note ? `<span class="note">${esc(entry.note)}</span>` : ""
              }</span>
              <span class="money ${entry.kind === "in" ? "up" : "down"}">${entry.kind === "in" ? "+" : "−"}${esc(formatVnd(entry.amount))}</span>
            </button>`,
          )
          .join("")}</div></div>`,
      )
      .join("");
  }
  $("extra").classList.toggle("hidden", state.entries.length === 0);
  document.querySelectorAll(".tools .seg button").forEach((button) => {
    button.classList.toggle("on", button.dataset.filter === filter);
  });
}

function card(title, rows, total, tone) {
  const body =
    rows.length === 0
      ? `<p class="empty">Chưa có.</p>`
      : rows
          .map(([name, amount]) => {
            const width = total > 0 ? Math.max(4, Math.round((amount / total) * 100)) : 0;
            return `<div class="bar-row"><div class="bar-meta"><span>${esc(name)}</span><span>${esc(formatVnd(amount))}</span></div><div class="track"><div class="fill ${tone}" style="width:${width}%"></div></div></div>`;
          })
          .join("");
  return `<section class="card"><h2>${title}</h2>${body}</section>`;
}

function openDraft(next) {
  draft = next;
  $("dialog-title").textContent = next.id ? "Sửa khoản" : next.kind === "out" ? "Ghi chi" : "Ghi thu";
  $("kind").querySelectorAll("button").forEach((button) => button.classList.toggle("on", button.dataset.kind === next.kind));
  $("amount").value = next.amount;
  $("note").value = next.note;
  $("date").value = next.date;
  $("chips").innerHTML = cats(next.kind)
    .map(
      (name) =>
        `<button type="button" class="chip${name === next.category ? " on" : ""}" data-cat="${esc(name)}">${esc(name)}</button>`,
    )
    .join("");
  $("delete").classList.toggle("hidden", !next.id);
  $("save").disabled = digitsToNumber(next.amount) <= 0;
  $("dialog").classList.remove("hidden");
  $("amount").focus();
}

function closeDialog() {
  draft = null;
  $("dialog").classList.add("hidden");
}

function fresh(kind) {
  const today = todayIso();
  const month = view === "book" ? state.month : currentMonth();
  openDraft({
    kind,
    amount: "",
    category: cats(kind)[0],
    date: today.startsWith(month) ? today : `${month}-01`,
    note: "",
  });
}

function step(delta) {
  state.month = shiftMonth(state.month, view === "history" ? delta * 12 : delta);
  render();
}
$("prev").addEventListener("click", () => step(-1));
$("next").addEventListener("click", () => step(1));
$("views").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button) setView(button.dataset.view);
});
$("months").addEventListener("click", (event) => {
  const button = event.target.closest("[data-month]");
  if (!button) return;
  state.month = button.dataset.month;
  setView("book");
});
$("goal").addEventListener("input", (event) => {
  event.target.value = formatDigits(event.target.value);
  state.goal = digitsToNumber(event.target.value);
  persist();
  renderSave();
});
$("limits").innerHTML = OUT_CATS.map(
  (name) => `<div class="limit" data-cat="${esc(name)}">
    <label><span>${esc(name)}</span><input inputmode="numeric" placeholder="Không đặt" autocomplete="off" /></label>
    <div class="track"><div class="fill up"></div></div>
    <p class="hint"></p>
  </div>`,
).join("");
$("limits").addEventListener("input", (event) => {
  const name = event.target.closest(".limit").dataset.cat;
  event.target.value = formatDigits(event.target.value);
  const amount = digitsToNumber(event.target.value);
  if (amount) state.limits[name] = amount;
  else delete state.limits[name];
  persist();
  renderSave();
});
document.querySelector(".tools .seg").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  filter = button.dataset.filter;
  render();
});
$("query").addEventListener("input", (event) => {
  query = event.target.value;
  render();
});
$("list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-id]");
  if (!button) return;
  const entry = state.entries.find((item) => item.id === button.dataset.id);
  if (!entry) return;
  openDraft({
    id: entry.id,
    kind: entry.kind,
    amount: formatDigits(String(entry.amount)),
    category: entry.category,
    date: entry.date,
    note: entry.note,
  });
});
$("add-in").addEventListener("click", () => fresh("in"));
$("add-out").addEventListener("click", () => fresh("out"));
$("close").addEventListener("click", closeDialog);
$("cancel").addEventListener("click", closeDialog);
$("shade").addEventListener("click", closeDialog);
$("kind").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || !draft) return;
  const kind = button.dataset.kind;
  const list = cats(kind);
  draft.kind = kind;
  if (!list.includes(draft.category)) draft.category = list[0];
  openDraft(draft);
});
$("chips").addEventListener("click", (event) => {
  const button = event.target.closest("[data-cat]");
  if (!button || !draft) return;
  draft.category = button.dataset.cat;
  openDraft(draft);
});
$("amount").addEventListener("input", (event) => {
  const formatted = formatDigits(event.target.value);
  event.target.value = formatted;
  if (draft) draft.amount = formatted;
  $("save").disabled = digitsToNumber(formatted) <= 0;
});
$("note").addEventListener("input", (event) => {
  if (draft) draft.note = event.target.value;
});
$("date").addEventListener("change", (event) => {
  if (draft) draft.date = event.target.value;
});
$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!draft) return;
  const amount = digitsToNumber($("amount").value);
  if (amount <= 0 || !$("date").value) return;
  const payload = {
    kind: draft.kind,
    amount,
    category: draft.category,
    date: $("date").value,
    note: $("note").value.trim(),
  };
  if (draft.id) {
    state.entries = state.entries.map((entry) => (entry.id === draft.id ? { ...entry, ...payload } : entry));
  } else {
    state.entries = [{ ...payload, id: uid() }, ...state.entries];
  }
  state.month = payload.date.slice(0, 7);
  persist();
  closeDialog();
  if (view === "book") render();
  else setView("book");
});
$("delete").addEventListener("click", () => {
  if (!draft?.id) return;
  state.entries = state.entries.filter((entry) => entry.id !== draft.id);
  persist();
  closeDialog();
  render();
});
$("export").addEventListener("click", () => {
  const lines = [["ngày", "loại", "nhóm", "số tiền", "ghi chú"].join(",")];
  for (const entry of [...monthEntries()].sort((a, b) => a.date.localeCompare(b.date))) {
    lines.push(
      [entry.date, entry.kind === "in" ? "thu" : "chi", entry.category, String(entry.amount), entry.note]
        .map((cell) => `"${String(cell).replaceAll('"', '""')}"`)
        .join(","),
    );
  }
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `thu-chi-${state.month}.csv`;
  link.click();
  URL.revokeObjectURL(url);
});
$("backup").addEventListener("click", () => {
  const blob = new Blob([snapshot()], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "thu-chi-sao-luu.json";
  link.click();
  URL.revokeObjectURL(url);
});
$("restore").addEventListener("change", async (event) => {
  const file = event.target.files && event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    if (!raw || !Array.isArray(raw.entries)) throw new Error("bad");
    if (state.entries.length && !window.confirm(`Nạp sổ sẽ thay ${state.entries.length} khoản đang có trên máy này. Tiếp tục?`)) return;
    if ("goal" in raw || "limits" in raw) Object.assign(state, readPlan(raw));
    state.entries = raw.entries.filter(
      (entry) =>
        entry &&
        typeof entry.id === "string" &&
        typeof entry.date === "string" &&
        (entry.kind === "in" || entry.kind === "out") &&
        Number(entry.amount) > 0 &&
        typeof entry.category === "string",
    );
    if (typeof raw.month === "string" && /^\d{4}-\d{2}$/.test(raw.month)) state.month = raw.month;
    persist();
    render();
  } catch {
    window.alert("Không đọc được file sao lưu.");
  }
});
$("clear").addEventListener("click", () => $("confirm").classList.remove("hidden"));
$("confirm-no").addEventListener("click", () => $("confirm").classList.add("hidden"));
$("confirm-shade").addEventListener("click", () => $("confirm").classList.add("hidden"));
$("confirm-yes").addEventListener("click", () => {
  state.entries = [];
  persist();
  $("confirm").classList.add("hidden");
  render();
});

render();

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
