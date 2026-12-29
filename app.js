const IN_CATS = ["Lương", "Bán hàng", "Được cho", "Thu khác"];
const OUT_CATS = ["Ăn uống", "Đi lại", "Nhà cửa", "Mua sắm", "Hóa đơn", "Chi khác"];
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

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw || !Array.isArray(raw.entries)) return { entries: [], month: currentMonth() };
    return { entries: raw.entries, month: raw.month || currentMonth() };
  } catch {
    return { entries: [], month: currentMonth() };
  }
}

const state = load();
let filter = "all";
let query = "";
let draft = null;

function persist() {
  localStorage.setItem(KEY, JSON.stringify({ entries: state.entries, month: state.month }));
}

function monthEntries() {
  return state.entries.filter((entry) => entry.date.startsWith(state.month));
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
  $("month").textContent = monthLabel(state.month);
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
  document.querySelectorAll(".seg button").forEach((button) => {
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
  openDraft({
    kind,
    amount: "",
    category: cats(kind)[0],
    date: today.startsWith(state.month) ? today : `${state.month}-01`,
    note: "",
  });
}

$("prev").addEventListener("click", () => {
  state.month = shiftMonth(state.month, -1);
  persist();
  render();
});
$("next").addEventListener("click", () => {
  state.month = shiftMonth(state.month, 1);
  persist();
  render();
});
document.querySelector(".seg").addEventListener("click", (event) => {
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
  if (payload.date.slice(0, 7) !== state.month) state.month = payload.date.slice(0, 7);
  persist();
  closeDialog();
  render();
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
  const blob = new Blob([JSON.stringify({ entries: state.entries, month: state.month })], {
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
