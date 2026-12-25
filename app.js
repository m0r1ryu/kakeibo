"use strict";

const STORAGE_KEY = "kakeibo-v1";
const KINDS = { need: "必要", want: "豊かさ", waste: "後悔" };

const $ = (id) => document.getElementById(id);

function emptyData() {
  return {
    version: 1,
    categories: [
      { id: "food", name: "食費", budget: null },
      { id: "daily", name: "日用品", budget: null },
      { id: "fun", name: "娯楽・交際", budget: null },
      { id: "other", name: "その他", budget: null },
    ],
    incomes: {},   // 例: { "2026-12": 200000 }
    expenses: [],  // { id, date, amount, categoryId, kind, memo }
  };
}

// 形が正しく、カレンダーに実在する日付かを調べる
function isRealDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(text);
}

// 保存データや読み込んだファイルの形が正しいかを調べる
function isValidData(d) {
  const isMoney = (n) => Number.isInteger(n) && n >= 0;
  if (!d || d.version !== 1) return false;
  if (!Array.isArray(d.categories) || !Array.isArray(d.expenses)) return false;
  if (!d.incomes || !Object.values(d.incomes).every(isMoney)) return false;
  const ids = emptyData().categories.map((c) => c.id);
  return (
    d.categories.length === ids.length &&
    d.categories.every((c, i) =>
      c && c.id === ids[i] && typeof c.name === "string" &&
      (c.budget === null || isMoney(c.budget))) &&
    d.expenses.every((e) =>
      e && typeof e.id === "string" && typeof e.memo === "string" &&
      isRealDate(e.date) && isMoney(e.amount) &&
      ids.includes(e.categoryId) && Object.hasOwn(KINDS, e.kind))
  );
}

let loadFailed = false;

function load() {
  const text = localStorage.getItem(STORAGE_KEY);
  if (text === null) return emptyData();
  try {
    const d = JSON.parse(text);
    if (isValidData(d)) return d;
  } catch (e) {
    console.error(e);
  }
  loadFailed = true;
  return emptyData();
}

// 保存できたときだけ画面のデータを入れ替える
function save(next) {
  if (loadFailed && !confirm("以前の記録を読み込めませんでした。上書きすると以前の記録は消えます。上書きしますか?")) {
    return false;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (e) {
    console.error(e);
    alert("保存できませんでした。端末の空き容量などを確認してください。");
    return false;
  }
  loadFailed = false;
  data = next;
  return true;
}

// 端末の時刻で "YYYY-MM-DD" を作る(toISOStringは日本時間とずれる)
function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

let data = load();
let month = today().slice(0, 7);
let editingId = null;

const yen = (n) => `${n < 0 ? "-" : ""}¥${Math.abs(n).toLocaleString("ja-JP")}`;
const sum = (list) => list.reduce((total, e) => total + e.amount, 0);
const monthExpenses = () => data.expenses.filter((e) => e.date.startsWith(month));
const categoryName = (id) => data.categories.find((c) => c.id === id).name;

// メモなどの文字はtextContentで入れる(HTMLとして実行させない)
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function status(spent, budget) {
  if (budget === null) return { level: "", text: "予算未設定" };
  if (spent > budget) return { level: "over", text: `超過 ${yen(spent - budget)}` };
  const warn = budget > 0 && spent * 100 >= budget * 80;
  return { level: warn ? "warn" : "", text: `${warn ? "注意 " : ""}残り ${yen(budget - spent)}` };
}

function renderHome() {
  const expenses = monthExpenses();
  const budgeted = data.categories.filter((c) => c.budget !== null);
  const totalBudget = budgeted.reduce((t, c) => t + c.budget, 0);
  // 予算がないカテゴリの支出は、残りの計算に入れない
  const spentInBudget = sum(expenses.filter((e) => budgeted.some((c) => c.id === e.categoryId)));
  const total = status(spentInBudget, budgeted.length ? totalBudget : null);

  $("total-left").textContent = budgeted.length ? yen(totalBudget - spentInBudget) : "未設定";
  $("total-left").className = total.level === "over" ? "big over-text" : "big";
  let detail = budgeted.length
    ? `予算 ${yen(totalBudget)} / 支出 ${yen(spentInBudget)}`
    : "「設定」で予算を入力してください";
  if (total.level === "over") detail += "(予算超過)";
  if (total.level === "warn") detail += "(注意: 80%以上)";
  if (budgeted.length && budgeted.length < data.categories.length) {
    detail += " ※予算未設定のカテゴリは除く";
  }
  $("total-detail").textContent = detail;

  $("category-status").replaceChildren(...data.categories.map((c) => {
    const spent = sum(expenses.filter((e) => e.categoryId === c.id));
    const s = status(spent, c.budget);
    const card = el("div", undefined, `envelope ${c.budget === null ? "unset" : s.level}`);
    const row = el("div", undefined, "row");
    row.append(el("strong", c.name), el("span", s.text, s.level === "over" ? "amount over-text" : "amount"));
    const bar = el("progress");
    bar.max = c.budget || 1;
    bar.value = c.budget === null ? 0 : Math.max(c.budget - spent, 0);
    bar.setAttribute("aria-label", `${c.name}の残り`);
    const budgetText = c.budget === null ? "" : ` / 予算 ${yen(c.budget)}`;
    card.append(row, bar, el("div", `支出 ${yen(spent)}${budgetText}`, "sub"));
    return card;
  }));

  const spentAll = sum(expenses);
  const rows = [["支出の合計", yen(spentAll)]];
  for (const [key, label] of Object.entries(KINDS)) {
    rows.push([`うち「${label}」`, yen(sum(expenses.filter((e) => e.kind === key))), `key key-${key}`]);
  }
  $("kind-bar").replaceChildren(...Object.keys(KINDS).map((key) => {
    const part = el("span", undefined, key);
    part.setAttribute("style", `flex-grow:${sum(expenses.filter((e) => e.kind === key))}`);
    return part;
  }));
  const income = data.incomes[month];
  rows.push(["収入", income === undefined ? "未入力" : yen(income)]);
  if (income !== undefined) rows.push(["収入 − 支出(固定費を除く)", yen(income - spentAll)]);
  $("summary").replaceChildren(...rows.flatMap(([k, v, mark]) => [el("dt", k, mark), el("dd", v)]));
}

function dayLabel(date) {
  const [y, m, d] = date.split("-").map(Number);
  return `${m}月${d}日(${"日月火水木金土"[new Date(y, m - 1, d).getDay()]})`;
}

function renderList() {
  const expenses = monthExpenses().sort((a, b) => b.date.localeCompare(a.date));
  if (!expenses.length) {
    $("expense-list").replaceChildren(el("li", "この月の記録はありません。", "empty"));
    return;
  }
  $("expense-list").replaceChildren(...expenses.map((e, i) => {
    const li = el("li");
    if (i === 0 || expenses[i - 1].date !== e.date) li.append(el("h2", dayLabel(e.date), "day"));
    const body = el("div", undefined, "entry-body");
    const row = el("div", undefined, "row");
    row.append(el("strong", categoryName(e.categoryId)), el("strong", yen(e.amount)));
    body.append(row, el("p", KINDS[e.kind], "sub"));
    if (e.memo) body.append(el("p", e.memo));
    li.append(body);

    const actions = el("div", undefined, "actions");
    const edit = el("button", "修正");
    edit.type = "button";
    edit.addEventListener("click", () => startEdit(e));
    const remove = el("button", "削除");
    remove.type = "button";
    remove.addEventListener("click", () => {
      if (!confirm(`${e.date} ${categoryName(e.categoryId)} ${yen(e.amount)} を削除しますか?`)) return;
      const unsaved = unsavedSettingIds();
      if (!save({ ...data, expenses: data.expenses.filter((x) => x.id !== e.id) })) return;
      if (editingId === e.id) resetForm();
      renderKeepingSettings(unsaved);
    });
    actions.append(edit, remove);
    li.append(actions);
    return li;
  }));
}

function renderCategoryOptions() {
  const selected = $("category").value;
  $("category").replaceChildren(...data.categories.map((c) => new Option(c.name, c.id)));
  if (selected) $("category").value = selected;
  $("category-buttons").replaceChildren(...data.categories.map((c) => {
    const button = el("button", c.name);
    button.type = "button";
    button.dataset.id = c.id;
    button.addEventListener("click", () => {
      $("category").value = c.id;
      syncCategoryButtons();
    });
    return button;
  }));
  syncCategoryButtons();
}

function syncCategoryButtons() {
  for (const button of $("category-buttons").children) {
    button.setAttribute("aria-pressed", String(button.dataset.id === $("category").value));
  }
}

function renderSettings() {
  $("category-settings").replaceChildren(...data.categories.map((c, i) => {
    const row = el("div", undefined, "row");
    const nameLabel = el("label");
    const name = el("input");
    name.id = `name-${c.id}`;
    name.value = c.name;
    name.required = true;
    name.maxLength = 20;
    nameLabel.append(el("span", `カテゴリ${i + 1}の名前`, "vh"), name);

    const budgetLabel = el("label");
    const budget = el("input");
    budget.id = `budget-${c.id}`;
    budget.type = "number";
    budget.inputMode = "numeric";
    budget.min = "0";
    budget.step = "100"; // 矢印は100円刻み(手入力は1円単位で可)
    budget.value = c.budget ?? "";
    budgetLabel.append(el("span", `カテゴリ${i + 1}の月の予算(円)`, "vh"), budget);

    row.append(nameLabel, budgetLabel);
    return row;
  }));
  $("income-label").textContent = `${monthLabel()}の収入(円)`;
  $("income").value = data.incomes[month] ?? "";
}

function monthLabel() {
  const [y, m] = month.split("-").map(Number);
  return `${y}年${m}月`;
}

function render() {
  $("month-label").textContent = monthLabel();
  renderCategoryOptions();
  renderHome();
  renderList();
  renderSettings();
}

function show(screen) {
  for (const section of document.querySelectorAll(".screen")) {
    section.hidden = section.id !== `screen-${screen}`;
  }
  for (const button of document.querySelectorAll("nav button")) {
    if (button.dataset.screen === screen) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  window.scrollTo(0, 0);
}

let toastTimer;
function toast(message) {
  $("toast").textContent = message;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 2000);
}

function resetForm() {
  editingId = null;
  $("expense-form").reset();
  syncCategoryButtons();
  $("date").value = today();
  $("form-title").textContent = "支出を入力";
  $("cancel-edit").hidden = true;
}

function startEdit(e) {
  editingId = e.id;
  $("amount").value = e.amount;
  $("category").value = e.categoryId;
  syncCategoryButtons();
  document.querySelector(`input[name="kind"][value="${e.kind}"]`).checked = true;
  $("date").value = e.date;
  $("memo").value = e.memo;
  $("form-title").textContent = "支出を修正";
  $("cancel-edit").hidden = false;
  show("input");
}

$("expense-form").addEventListener("submit", (event) => {
  event.preventDefault();
  // フォームの自動チェックを止めているので、ここで金額と日付を確認する
  if (!/^\d+$/.test($("amount").value) || Number($("amount").value) < 1) {
    alert("金額は1以上の整数で入力してください。");
    return;
  }
  if (!$("date").value) {
    alert("日付を入力してください。");
    return;
  }
  const expense = {
    id: editingId ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: $("date").value,
    amount: Number($("amount").value),
    categoryId: $("category").value,
    kind: document.querySelector('input[name="kind"]:checked').value,
    memo: $("memo").value.trim(),
  };
  const others = data.expenses.filter((e) => e.id !== expense.id);
  const unsaved = unsavedSettingIds();
  if (!save({ ...data, expenses: [...others, expense] })) return;
  const wasEditing = editingId !== null;
  // 未保存の設定があるときは月を移動しない(収入欄が別の月のものにならないように)
  if (!unsaved.length) month = expense.date.slice(0, 7);
  resetForm();
  renderKeepingSettings(unsaved);
  if (wasEditing) show("list");
  toast("保存しました");
});

$("cancel-edit").addEventListener("click", () => {
  resetForm();
  show("list");
});

$("settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const number = (text) => (text === "" ? null : Number(text));
  // フォームの自動チェックを止めているので、ここで金額を確認する
  const inputs = [...data.categories.map((c) => $(`budget-${c.id}`)), $("income")];
  const invalid = inputs.some((input) =>
    input.validity?.badInput || !/^\d*$/.test(input.value));
  if (invalid) {
    alert("金額は0以上の整数で入力してください。");
    return;
  }
  const categories = data.categories.map((c) => ({
    id: c.id,
    name: $(`name-${c.id}`).value.trim() || c.name,
    budget: number($(`budget-${c.id}`).value),
  }));
  const incomes = { ...data.incomes };
  const income = number($("income").value);
  if (income === null) delete incomes[month];
  else incomes[month] = income;
  if (!save({ ...data, categories, incomes })) return;
  render();
  toast("設定を保存しました");
});

$("export").addEventListener("click", async () => {
  const name = `kakeibo-${today()}.json`;
  const file = new File([JSON.stringify(data, null, 2)], name, { type: "application/json" });
  // iPhoneでは共有メニューから「ファイルに保存」を選べる
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
      console.error(e);
    }
  }
  const link = el("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

$("import").addEventListener("change", async () => {
  const file = $("import").files[0];
  if (!file) return;
  let next;
  try {
    next = JSON.parse(await file.text());
  } catch (e) {
    console.error(e);
  }
  $("import").value = "";
  if (!isValidData(next)) {
    alert("このファイルは読み込めません。家計簿の書き出しファイルを選んでください。");
    return;
  }
  const warning = hasUnsavedSettings() ? "保存していない設定の入力は消えます。" : "";
  if (!confirm(`今の記録を、ファイルの内容(${next.expenses.length}件)に置き換えますか?${warning}`)) return;
  if (!save(next)) return;
  resetForm();
  render();
  toast("読み込みました");
});

// 設定画面の、保存していない入力欄のIDを返す
function unsavedSettingIds() {
  const fields = data.categories.flatMap((c) =>
    [[`name-${c.id}`, c.name], [`budget-${c.id}`, c.budget]]);
  fields.push(["income", data.incomes[month]]);
  return fields
    .filter(([id, saved]) => $(id).validity.badInput || $(id).value !== String(saved ?? ""))
    .map(([id]) => id);
}

const hasUnsavedSettings = () => unsavedSettingIds().length > 0;

// 画面を描き直しても、保存していない設定の入力は残す
// (数字として読めない入力は値を取り出せないので、保存済みの値に戻る)
function renderKeepingSettings(ids) {
  const typed = ids.filter((id) => !$(id).validity.badInput).map((id) => [id, $(id).value]);
  render();
  for (const [id, value] of typed) $(id).value = value;
}

function moveMonth(step) {
  if (hasUnsavedSettings() &&
      !confirm("保存していない設定があります。月を切り替えると入力が消えます。切り替えますか?")) {
    return;
  }
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + step, 1);
  month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  render();
}
$("prev-month").addEventListener("click", () => moveMonth(-1));
$("next-month").addEventListener("click", () => moveMonth(1));

for (const button of document.querySelectorAll("nav button")) {
  button.addEventListener("click", () => show(button.dataset.screen));
}

render();
resetForm();
show("home");
if (loadFailed) alert("保存された記録を読み込めませんでした。上書きする前に確認します。");
