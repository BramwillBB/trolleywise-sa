// TrolleyWise SA — main UI controller. Local-first, offline, zero running cost.
import { CATEGORIES, DEFAULT_CATEGORY_ORDER, SEED_STORES, SEED_CATALOG, categoryById } from "./data.js";
import { db, settings, uid, seedIfEmpty } from "./db.js";
import {
  buildProfiles, replenishmentSuggestions, latestPrice, cheapestStore,
  basketComparison, isShoppingDay,
} from "./intelligence.js";
import { barcodeSupported, startScan } from "./scanner.js";
import { recognizePrice } from "./ocr.js";
import { Sync, mergeDecisions, SETUP_SQL } from "./sync.js";

// ---------- in-memory state (rehydrated from IndexedDB) ----------
const state = {
  stores: [], items: [], listItems: [], prices: [], purchases: [],
  activeStoreId: null, shoppingDays: [6, 0], tab: "list",
};

let deferredInstall = null; // captured beforeinstallprompt event
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

const $ = (sel, root = document) => root.querySelector(sel);
const money = (n) => "R " + (Number(n) || 0).toFixed(2);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const itemById = (id) => state.items.find((i) => i.id === id);
const storeById = (id) => state.stores.find((s) => s.id === id);
const activeStore = () => storeById(state.activeStoreId) || state.stores[0];

async function loadAll() {
  [state.stores, state.items, state.listItems, state.prices, state.purchases] =
    await Promise.all([
      db.all("stores"), db.all("items"), db.all("listItems"),
      db.all("prices"), db.all("purchases"),
    ]);
  // IndexedDB returns rows in key order; present stores in the curated/added order.
  state.stores.sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));
  state.activeStoreId = await settings.get("activeStoreId", state.stores[0]?.id);
  state.shoppingDays = await settings.get("shoppingDays", [6, 0]);
  state.sync = await settings.get("sync", { url: "", key: "", household: "", on: false });
}

// Order categories according to the active store's preference.
function orderedCategoryIds() {
  const store = activeStore();
  const order = (store && store.categoryOrder) || DEFAULT_CATEGORY_ORDER;
  return order;
}

// Group list items by category, sorted by the active store's aisle order.
function groupedList(items) {
  const order = orderedCategoryIds();
  const groups = new Map();
  for (const li of items) {
    const it = itemById(li.itemId);
    const cat = it ? it.categoryId : "other";
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(li);
  }
  return order
    .filter((c) => groups.has(c))
    .map((c) => ({ category: categoryById(c), items: groups.get(c) }));
}

// ---------- item / list operations ----------
async function findOrCreateItem(name, { barcode = "", categoryId = "other" } = {}) {
  const norm = name.trim().toLowerCase();
  if (barcode) {
    const byBc = state.items.find((i) => i.barcode && i.barcode === barcode);
    if (byBc) return byBc;
  }
  let item = state.items.find((i) => i.name.trim().toLowerCase() === norm);
  if (!item) {
    item = { id: uid(), name: name.trim(), categoryId, unit: "ea", barcode, cadenceDays: null, lastBoughtAt: null, updatedAt: Date.now() };
    await db.put("items", item);
    state.items.push(item);
    markDirty("item", item.id, item);
  } else if (barcode && !item.barcode) {
    item.barcode = barcode;
    item.updatedAt = Date.now();
    await db.put("items", item);
    markDirty("item", item.id, item);
  }
  return item;
}

async function addToList(itemId, qty = 1) {
  const existing = state.listItems.find((li) => li.itemId === itemId && !li.checked);
  if (existing) {
    existing.qty = (existing.qty || 1) + qty;
    existing.updatedAt = Date.now();
    await db.put("listItems", existing);
    markDirty("listItem", existing.id, existing);
  } else {
    const li = { id: uid(), itemId, qty, note: "", checked: false, addedAt: Date.now(), updatedAt: Date.now() };
    await db.put("listItems", li);
    state.listItems.push(li);
    markDirty("listItem", li.id, li);
  }
}

async function updateListItem(li) {
  li.updatedAt = Date.now();
  await db.put("listItems", li);
  markDirty("listItem", li.id, li);
}
async function removeListItem(id) {
  await db.delete("listItems", id);
  state.listItems = state.listItems.filter((li) => li.id !== id);
  markDirty("listItem", id, null, true);
}

async function setPrice(itemId, storeId, price, unitPrice = null) {
  const rec = { id: uid(), itemId, storeId, price: Number(price), unitPrice, capturedAt: Date.now(), source: "manual" };
  await db.put("prices", rec);
  state.prices.push(rec);
}

async function finishShop() {
  const store = activeStore();
  const checked = state.listItems.filter((li) => li.checked);
  if (!checked.length) { toast("Nothing ticked off yet."); return; }
  const now = Date.now();
  for (const li of checked) {
    const lp = latestPrice(state.prices, li.itemId, store.id);
    const purchase = { id: uid(), itemId: li.itemId, storeId: store.id, qty: li.qty || 1, price: lp ? lp.price : null, purchasedAt: now };
    await db.put("purchases", purchase);
    state.purchases.push(purchase);
    const it = itemById(li.itemId);
    if (it) { it.lastBoughtAt = now; it.updatedAt = now; await db.put("items", it); markDirty("item", it.id, it); }
    await removeListItem(li.id);
  }
  await settings.set("lastTripAt", now);
  toast(`Shop logged at ${store.name} — ${checked.length} item(s).`);
  render();
}

// ---------- rendering ----------
const app = () => $("#app");

function render() {
  const root = app();
  root.innerHTML = "";
  root.appendChild(renderHeader());
  const view = document.createElement("main");
  view.className = "view";
  if (state.tab === "list") renderListView(view);
  else if (state.tab === "shop") renderShopView(view);
  else if (state.tab === "prices") renderPricesView(view);
  else if (state.tab === "smart") renderSmartView(view);
  else if (state.tab === "settings") renderSettingsView(view);
  root.appendChild(view);
  root.appendChild(renderNav());
}

function renderHeader() {
  const h = document.createElement("header");
  h.className = "topbar";
  const store = activeStore();
  h.innerHTML = `
    <div class="brand">Trolley<span>Wise</span></div>
    <label class="store-pick">
      <span class="dot" style="background:${esc(store?.color || "#1B7A43")}"></span>
      <select id="storeSelect" aria-label="Active store">
        ${state.stores.map((s) => `<option value="${s.id}" ${s.id === state.activeStoreId ? "selected" : ""}>${esc(s.name)}${s.branch ? " · " + esc(s.branch) : ""}</option>`).join("")}
      </select>
    </label>`;
  h.querySelector("#storeSelect").addEventListener("change", async (e) => {
    state.activeStoreId = e.target.value;
    await settings.set("activeStoreId", state.activeStoreId);
    render();
  });
  return h;
}

function renderNav() {
  const nav = document.createElement("nav");
  nav.className = "tabbar";
  const tabs = [
    ["list", "📝", "List"], ["shop", "🛒", "Shop"], ["prices", "🏷️", "Prices"],
    ["smart", "✨", "Smart"], ["settings", "⚙️", "Settings"],
  ];
  nav.innerHTML = tabs.map(([id, icon, label]) =>
    `<button class="tab ${state.tab === id ? "active" : ""}" data-tab="${id}">
       <span class="ti">${icon}</span><span class="tl">${label}</span></button>`).join("");
  nav.querySelectorAll(".tab").forEach((b) =>
    b.addEventListener("click", () => { state.tab = b.dataset.tab; render(); }));
  return nav;
}

// ----- List view -----
function renderListView(view) {
  const active = state.listItems.filter((li) => !li.checked);
  const profiles = buildProfiles(state.items, state.purchases);
  const onListIds = new Set(state.listItems.map((li) => li.itemId));
  const suggestions = replenishmentSuggestions(profiles, onListIds).slice(0, 8);

  if (deferredInstall && !isStandalone() && !sessionStorage.getItem("hideInstall")) {
    const ib = document.createElement("div");
    ib.className = "banner install-banner";
    ib.innerHTML = `📲 <b>Install TrolleyWise</b> for offline use.
      <span class="banner-actions"><button id="ibInstall" class="primary sm">Install</button>
      <button id="ibX" class="linkbtn">Not now</button></span>`;
    view.appendChild(ib);
    ib.querySelector("#ibInstall").addEventListener("click", triggerInstall);
    ib.querySelector("#ibX").addEventListener("click", () => { sessionStorage.setItem("hideInstall", "1"); render(); });
  }

  const addbar = document.createElement("div");
  addbar.className = "addbar";
  addbar.innerHTML = `
    <input id="addInput" list="catalogList" placeholder="Add item (e.g. milk)…" autocomplete="off" />
    <datalist id="catalogList">
      ${state.items.map((i) => `<option value="${esc(i.name)}">`).join("")}
    </datalist>
    <button id="addBtn" class="primary">Add</button>
    <button id="scanBtn" class="ghost" title="Scan barcode">📷</button>`;
  view.appendChild(addbar);

  if (suggestions.length) {
    const chips = document.createElement("div");
    chips.className = "chips";
    chips.innerHTML = `<div class="chips-label">✨ Suggested — likely due</div>` +
      suggestions.map((p) =>
        `<button class="chip" data-add="${p.item.id}">${esc(p.item.name)}${p.dueInDays != null ? ` <em>${p.dueInDays <= 0 ? "due" : p.dueInDays + "d"}</em>` : ""}</button>`).join("");
    view.appendChild(chips);
    chips.querySelectorAll("[data-add]").forEach((b) =>
      b.addEventListener("click", async () => { await addToList(b.dataset.add); render(); }));
  }

  if (!active.length) {
    view.appendChild(emptyState("Your list is empty", "Type an item above, tap a suggestion, or scan a barcode."));
  } else {
    const groups = groupedList(active);
    for (const g of groups) view.appendChild(renderGroup(g, false));
    const foot = document.createElement("div");
    foot.className = "listfoot";
    foot.innerHTML = `<span>${active.length} item(s)</span>
      <button id="goShop" class="primary">Start shopping →</button>`;
    foot.querySelector("#goShop").addEventListener("click", () => { state.tab = "shop"; render(); });
    view.appendChild(foot);
  }

  // wire add bar
  const input = $("#addInput", view);
  const doAdd = async () => {
    const name = input.value.trim();
    if (!name) return;
    const item = await findOrCreateItem(name);
    await addToList(item.id);
    input.value = "";
    render();
    setTimeout(() => $("#addInput")?.focus(), 0);
  };
  $("#addBtn", view).addEventListener("click", doAdd);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") doAdd(); });
  $("#scanBtn", view).addEventListener("click", openScanner);
  setTimeout(() => input.focus(), 0);
}

function renderGroup(g, shopMode) {
  const sec = document.createElement("section");
  sec.className = "aisle";
  sec.innerHTML = `<h3 class="aisle-h"><span>${g.category.icon}</span>${esc(g.category.name)}</h3>`;
  const ul = document.createElement("ul");
  ul.className = "items";
  for (const li of g.items) ul.appendChild(renderRow(li, shopMode));
  sec.appendChild(ul);
  return sec;
}

function renderRow(li, shopMode) {
  const it = itemById(li.itemId);
  const store = activeStore();
  const lp = latestPrice(state.prices, li.itemId, store.id);
  const row = document.createElement("li");
  row.className = "row" + (li.checked ? " checked" : "");
  row.innerHTML = `
    <button class="check" aria-label="toggle">${li.checked ? "✓" : ""}</button>
    <div class="row-main">
      <div class="row-name">${esc(it ? it.name : "—")}</div>
      <div class="row-sub">
        <span class="qty">×${li.qty || 1}</span>
        ${lp ? `<span class="price">${money(lp.price)}</span>` : `<button class="addprice" data-item="${li.itemId}">+ price</button>`}
      </div>
    </div>
    <div class="row-actions">
      <button class="qtybtn" data-d="-1">−</button>
      <button class="qtybtn" data-d="1">+</button>
      <button class="del" title="remove">✕</button>
    </div>`;
  row.querySelector(".check").addEventListener("click", async () => {
    li.checked = !li.checked; await updateListItem(li); render();
  });
  row.querySelectorAll(".qtybtn").forEach((b) => b.addEventListener("click", async () => {
    li.qty = Math.max(1, (li.qty || 1) + Number(b.dataset.d));
    await updateListItem(li); render();
  }));
  row.querySelector(".del").addEventListener("click", async () => { await removeListItem(li.id); render(); });
  const ap = row.querySelector(".addprice");
  if (ap) ap.addEventListener("click", () => openPriceDialog(li.itemId));
  return row;
}

// ----- Shop view (in-store, aisle-ordered, running total) -----
function renderShopView(view) {
  const all = state.listItems;
  if (!all.length) { view.appendChild(emptyState("Nothing to shop", "Add items on the List tab first.")); return; }
  const store = activeStore();
  const done = all.filter((li) => li.checked).length;
  const total = all.reduce((sum, li) => {
    const lp = latestPrice(state.prices, li.itemId, store.id);
    return sum + (lp ? lp.price * (li.qty || 1) : 0);
  }, 0);
  const missing = all.filter((li) => !latestPrice(state.prices, li.itemId, store.id)).length;

  const bar = document.createElement("div");
  bar.className = "shopbar";
  bar.innerHTML = `
    <div class="progress"><div class="progress-fill" style="width:${Math.round((done / all.length) * 100)}%"></div></div>
    <div class="shopstats">
      <span>${done}/${all.length} picked</span>
      <strong>${money(total)}${missing ? ` <em>(+${missing} no price)</em>` : ""}</strong>
    </div>
    <div class="shophint">Walking order for <b>${esc(store.name)}</b></div>`;
  view.appendChild(bar);

  const groups = groupedList(all);
  for (const g of groups) view.appendChild(renderGroup(g, true));

  const foot = document.createElement("div");
  foot.className = "listfoot";
  foot.innerHTML = `<button id="finish" class="primary">Finish shop & log prices</button>`;
  foot.querySelector("#finish").addEventListener("click", finishShop);
  view.appendChild(foot);
}

// ----- Prices view (history + basket comparison) -----
function renderPricesView(view) {
  // Basket comparison across stores
  const cmp = basketComparison(state.listItems, state.items, state.prices, state.stores)
    .filter((c) => c.known > 0).slice(0, 6);
  const cmpBox = document.createElement("section");
  cmpBox.className = "card";
  cmpBox.innerHTML = `<h3>🧮 Basket comparison</h3>` +
    (state.listItems.length === 0
      ? `<p class="muted">Add items to your list to compare store totals.</p>`
      : cmp.length === 0
        ? `<p class="muted">No prices captured yet. Add prices below or while shopping.</p>`
        : `<table class="cmp"><tbody>${cmp.map((c, i) => `
            <tr class="${i === 0 ? "best" : ""}">
              <td>${esc(c.store.name)}${i === 0 ? ' <span class="tag">cheapest</span>' : ""}</td>
              <td class="num">${money(c.total)}</td>
              <td class="num muted">${c.complete ? "all priced" : c.missing + " missing"}</td>
            </tr>`).join("")}</tbody></table>`);
  view.appendChild(cmpBox);

  // Add a price
  const addBox = document.createElement("section");
  addBox.className = "card";
  addBox.innerHTML = `
    <h3>🏷️ Capture a price</h3>
    <div class="pricegrid">
      <input id="pItem" list="catalogList2" placeholder="Item" autocomplete="off"/>
      <datalist id="catalogList2">${state.items.map((i) => `<option value="${esc(i.name)}">`).join("")}</datalist>
      <select id="pStore">${state.stores.map((s) => `<option value="${s.id}" ${s.id === state.activeStoreId ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
      <input id="pPrice" type="number" inputmode="decimal" step="0.01" placeholder="R price"/>
      <button id="pScan" class="ghost">📷 Scan ticket</button>
      <button id="pSave" class="primary">Save</button>
    </div>
    <p class="muted tiny">Scan the shelf price ticket, or type it. Tap 📷 on the List tab to scan an item's barcode.</p>`;
  view.appendChild(addBox);
  addBox.querySelector("#pScan").addEventListener("click", () =>
    openTicketScanner((price) => { if (price != null) addBox.querySelector("#pPrice").value = price; }));
  addBox.querySelector("#pSave").addEventListener("click", async () => {
    const name = addBox.querySelector("#pItem").value.trim();
    const price = parseFloat(addBox.querySelector("#pPrice").value);
    const storeId = addBox.querySelector("#pStore").value;
    if (!name || !(price >= 0)) { toast("Enter an item and price."); return; }
    const item = await findOrCreateItem(name);
    await setPrice(item.id, storeId, price);
    toast(`Saved ${money(price)} for ${item.name}.`);
    render();
  });

  // Price history per item (with cheapest store)
  const itemsWithPrices = state.items
    .filter((i) => state.prices.some((p) => p.itemId === i.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const histBox = document.createElement("section");
  histBox.className = "card";
  if (!itemsWithPrices.length) {
    histBox.innerHTML = `<h3>📈 Price history</h3><p class="muted">No prices yet.</p>`;
  } else {
    histBox.innerHTML = `<h3>📈 Price history</h3>` + itemsWithPrices.map((it) => {
      const cheap = cheapestStore(state.prices, it.id);
      const rows = state.prices.filter((p) => p.itemId === it.id)
        .sort((a, b) => b.capturedAt - a.capturedAt).slice(0, 4)
        .map((p) => `<li><span>${esc(storeById(p.storeId)?.name || "?")}</span>
            <span class="num ${cheap && p.id === cheap.id ? "best" : ""}">${money(p.price)}</span>
            <span class="muted tiny">${new Date(p.capturedAt).toLocaleDateString("en-ZA")}</span></li>`).join("");
      return `<details><summary>${esc(it.name)} ${cheap ? `<span class="muted">— cheapest ${money(cheap.price)} @ ${esc(storeById(cheap.storeId)?.name || "?")}</span>` : ""}</summary>
        <ul class="hist">${rows}</ul></details>`;
    }).join("");
  }
  view.appendChild(histBox);
}

// ----- Smart view (intelligence) -----
function renderSmartView(view) {
  if (isShoppingDay(state.shoppingDays)) {
    const banner = document.createElement("div");
    banner.className = "banner";
    banner.innerHTML = `🗓️ <b>It's a usual shopping day.</b> Want to build this week's list?
      <button id="buildWeek" class="primary sm">Build weekly list</button>`;
    banner.querySelector("#buildWeek").addEventListener("click", addAllDue);
    view.appendChild(banner);
  }

  const profiles = buildProfiles(state.items, state.purchases);
  const onList = new Set(state.listItems.map((li) => li.itemId));
  const due = replenishmentSuggestions(profiles, onList);
  const weekly = profiles.filter((p) => p.isWeekly).sort((a, b) => a.item.name.localeCompare(b.item.name));

  const dueBox = document.createElement("section");
  dueBox.className = "card";
  dueBox.innerHTML = `<h3>✨ Likely due for replenishment</h3>` +
    (due.length === 0
      ? `<p class="muted">Nothing flagged yet. As you finish shops, TrolleyWise learns how often you buy each item.</p>`
      : `<div class="chips">${due.slice(0, 12).map((p) =>
          `<button class="chip" data-add="${p.item.id}">${esc(p.item.name)} <em>${p.dueInDays != null ? (p.dueInDays <= 0 ? "due" : p.dueInDays + "d") : "new"}</em></button>`).join("")}</div>
         <button id="addAllDue" class="primary sm" style="margin-top:10px">Add all due to list</button>`);
  view.appendChild(dueBox);
  dueBox.querySelectorAll("[data-add]").forEach((b) =>
    b.addEventListener("click", async () => { await addToList(b.dataset.add); toast("Added."); render(); }));
  const aad = dueBox.querySelector("#addAllDue");
  if (aad) aad.addEventListener("click", addAllDue);

  const weeklyBox = document.createElement("section");
  weeklyBox.className = "card";
  weeklyBox.innerHTML = `<h3>🔁 Your repetitive weekly items</h3>` +
    (weekly.length === 0
      ? `<p class="muted">Detected automatically once you've bought an item a few times on a short cycle.</p>`
      : `<ul class="plain">${weekly.map((p) =>
          `<li>${esc(p.item.name)} <span class="muted tiny">every ~${Math.round(p.cadence)}d · ${p.purchaseCount}× bought</span></li>`).join("")}</ul>`);
  view.appendChild(weeklyBox);

  const how = document.createElement("p");
  how.className = "muted tiny center";
  how.textContent = "All predictions run on your phone from your own history — no account, no cloud, no cost.";
  view.appendChild(how);
}

async function addAllDue() {
  const profiles = buildProfiles(state.items, state.purchases);
  const onList = new Set(state.listItems.map((li) => li.itemId));
  const due = replenishmentSuggestions(profiles, onList);
  if (!due.length) { toast("Nothing due right now."); return; }
  for (const p of due) await addToList(p.item.id);
  toast(`Added ${due.length} item(s) to your list.`);
  state.tab = "list"; render();
}

// ----- Settings view -----
function renderSettingsView(view) {
  view.appendChild(renderInstallCard());
  // Stores
  const storeBox = document.createElement("section");
  storeBox.className = "card";
  storeBox.innerHTML = `<h3>🏬 Stores</h3>
    <p class="muted tiny">Set a branch name and drag aisles into your store's layout.</p>
    <div id="storeList"></div>
    <div class="addbar">
      <input id="newStore" placeholder="Add a store name…"/>
      <button id="addStore" class="primary">Add</button>
    </div>`;
  view.appendChild(storeBox);
  const sl = storeBox.querySelector("#storeList");
  for (const s of state.stores) sl.appendChild(renderStoreEditor(s));
  storeBox.querySelector("#addStore").addEventListener("click", async () => {
    const name = storeBox.querySelector("#newStore").value.trim();
    if (!name) return;
    const maxOrder = state.stores.reduce((m, x) => Math.max(m, x.order ?? 0), 0);
    const s = { id: uid(), name, chain: name, branch: "", color: "#1B7A43", order: maxOrder + 1, categoryOrder: [...DEFAULT_CATEGORY_ORDER] };
    await db.put("stores", s); state.stores.push(s); render();
  });

  // Shopping days
  const dayBox = document.createElement("section");
  dayBox.className = "card";
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  dayBox.innerHTML = `<h3>🗓️ Usual shopping days</h3>
    <div class="days">${dayNames.map((d, i) =>
      `<button class="day ${state.shoppingDays.includes(i) ? "on" : ""}" data-day="${i}">${d}</button>`).join("")}</div>`;
  view.appendChild(dayBox);
  dayBox.querySelectorAll(".day").forEach((b) => b.addEventListener("click", async () => {
    const d = Number(b.dataset.day);
    state.shoppingDays = state.shoppingDays.includes(d)
      ? state.shoppingDays.filter((x) => x !== d) : [...state.shoppingDays, d];
    await settings.set("shoppingDays", state.shoppingDays); render();
  }));

  // Data: backup / restore / reset
  const dataBox = document.createElement("section");
  dataBox.className = "card";
  dataBox.innerHTML = `<h3>💾 Your data</h3>
    <p class="muted tiny">Everything is stored on this device. Back it up to a file (free) or move it to another phone.</p>
    <div class="btnrow">
      <button id="exportBtn" class="ghost">Export backup</button>
      <label class="ghost filelabel">Import backup<input id="importFile" type="file" accept="application/json" hidden/></label>
      <button id="resetBtn" class="danger">Reset app</button>
    </div>`;
  view.appendChild(dataBox);
  dataBox.querySelector("#exportBtn").addEventListener("click", exportData);
  dataBox.querySelector("#importFile").addEventListener("change", importData);
  dataBox.querySelector("#resetBtn").addEventListener("click", resetApp);

  view.appendChild(renderSyncCard());

  const ver = document.createElement("p");
  ver.className = "muted tiny center";
  ver.textContent = "TrolleyWise SA · MVP v0.1 · works offline";
  view.appendChild(ver);
}

function renderSyncCard() {
  const c = document.createElement("section");
  c.className = "card";
  const s = state.sync || {};
  c.innerHTML = `<h3>☁️ Cloud sync &amp; shared list <span class="muted tiny">(optional, free)</span></h3>
    <p class="muted tiny">Share one list across phones at home. Powered by <b>your own free Supabase project</b>, so the app stays free. Currently: <b id="syncStatus">${s.on ? "On" : "Off"}</b></p>
    <label class="field">Project URL
      <input id="syURL" placeholder="https://xxxx.supabase.co" value="${esc(s.url || "")}"/>
    </label>
    <label class="field">Anon public key
      <input id="syKey" type="password" placeholder="eyJhbGci…" value="${esc(s.key || "")}"/>
    </label>
    <label class="field">Household code (share with your family)
      <span class="inline"><input id="syHouse" placeholder="household code" value="${esc(s.household || "")}"/><button id="syGen" class="ghost">Generate</button></span>
    </label>
    <div class="btnrow">
      <button id="sySql" class="ghost">① Setup SQL</button>
      <button id="syTest" class="ghost">② Test</button>
      <button id="syToggle" class="primary">${s.on ? "Disable sync" : "③ Enable sync"}</button>
    </div>
    <p id="syMsg" class="muted tiny"></p>`;
  const readCfg = () => ({
    url: c.querySelector("#syURL").value.trim(),
    key: c.querySelector("#syKey").value.trim(),
    household: c.querySelector("#syHouse").value.trim(),
    on: !!(state.sync && state.sync.on),
  });
  const setMsg = (t, ok) => { const m = c.querySelector("#syMsg"); m.textContent = t; m.style.color = ok ? "var(--green-d)" : "var(--danger)"; };
  c.querySelector("#syGen").addEventListener("click", () => {
    c.querySelector("#syHouse").value = (crypto.randomUUID ? crypto.randomUUID() : "h-" + Math.random().toString(36).slice(2) + Date.now().toString(36));
  });
  c.querySelector("#sySql").addEventListener("click", showSqlModal);
  c.querySelector("#syTest").addEventListener("click", async () => {
    const cl = new Sync(readCfg());
    if (!cl.configured) { setMsg("Fill in URL, key and household code first.", false); return; }
    setMsg("Testing…", true);
    try { await cl.test(); setMsg("✓ Connected — setup looks good.", true); }
    catch (e) { setMsg("✗ " + e.message, false); }
  });
  c.querySelector("#syToggle").addEventListener("click", async () => {
    const cfg = readCfg();
    if (!(state.sync && state.sync.on)) {
      const cl = new Sync(cfg);
      if (!cl.configured) { setMsg("Fill in URL, key and household code first.", false); return; }
      setMsg("Enabling…", true);
      try { await cl.test(); } catch (e) { setMsg("✗ " + e.message, false); return; }
      state.sync = { ...cfg, on: true }; await settings.set("sync", state.sync);
      startSync(); await pushAllLocal(); await syncPull();
      toast("Cloud sync enabled.");
    } else {
      state.sync = { ...cfg, on: false }; await settings.set("sync", state.sync); stopSync();
      toast("Sync disabled — data stays on this device.");
    }
    render();
  });
  return c;
}

function showSqlModal() {
  const modal = makeModal();
  modal.body.innerHTML = `<h3>One-time Supabase setup</h3>
    <ol class="howto">
      <li>Create a free project at <b>supabase.com</b>.</li>
      <li>Open <b>SQL Editor</b> → paste &amp; run the script below.</li>
      <li>In <b>Settings → API</b>, copy the <b>Project URL</b> and <b>anon public</b> key into TrolleyWise.</li>
    </ol>
    <textarea id="sqlBox" readonly rows="9" class="sqlbox">${esc(SETUP_SQL)}</textarea>
    <button id="copySql" class="primary full">Copy SQL</button>`;
  modal.body.querySelector("#copySql").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(SETUP_SQL); toast("SQL copied."); }
    catch (_) { const t = modal.body.querySelector("#sqlBox"); t.select(); document.execCommand("copy"); toast("SQL copied."); }
  });
}

function renderStoreEditor(s) {
  const wrap = document.createElement("details");
  wrap.className = "storeed";
  wrap.innerHTML = `
    <summary><span class="dot" style="background:${esc(s.color)}"></span>${esc(s.name)}${s.branch ? " · " + esc(s.branch) : ""}</summary>
    <label class="field">Branch
      <input class="branch" value="${esc(s.branch || "")}" placeholder="e.g. Canal Walk"/>
    </label>
    <div class="field">Aisle order (drag to match the store)
      <ul class="aisleorder"></ul>
    </div>`;
  wrap.querySelector(".branch").addEventListener("change", async (e) => {
    s.branch = e.target.value.trim(); await db.put("stores", s); render();
  });
  const ul = wrap.querySelector(".aisleorder");
  for (const cid of s.categoryOrder) {
    const cat = categoryById(cid);
    const li = document.createElement("li");
    li.draggable = true; li.dataset.cid = cid;
    li.innerHTML = `<span class="grip">⋮⋮</span>${cat.icon} ${esc(cat.name)}`;
    ul.appendChild(li);
  }
  enableDragSort(ul, async () => {
    s.categoryOrder = [...ul.querySelectorAll("li")].map((li) => li.dataset.cid);
    await db.put("stores", s);
  });
  return wrap;
}

// Simple drag-to-reorder for a <ul>.
function enableDragSort(ul, onChange) {
  let dragEl = null;
  ul.addEventListener("dragstart", (e) => { dragEl = e.target.closest("li"); e.target.classList.add("dragging"); });
  ul.addEventListener("dragend", (e) => { e.target.classList.remove("dragging"); onChange && onChange(); });
  ul.addEventListener("dragover", (e) => {
    e.preventDefault();
    const after = [...ul.querySelectorAll("li:not(.dragging)")].find((li) => {
      const r = li.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    });
    if (!dragEl) return;
    if (after) ul.insertBefore(dragEl, after); else ul.appendChild(dragEl);
  });
}

// ---------- backup / restore ----------
async function exportData() {
  const data = {
    _app: "trolleywise", _version: 1, exportedAt: new Date().toISOString(),
    stores: state.stores, items: state.items, listItems: state.listItems,
    prices: state.prices, purchases: state.purchases,
    settings: { activeStoreId: state.activeStoreId, shoppingDays: state.shoppingDays },
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `trolleywise-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

async function importData(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data._app !== "trolleywise") throw new Error("Not a TrolleyWise backup");
    for (const store of ["stores", "items", "listItems", "prices", "purchases"]) {
      await db.clear(store);
      if (Array.isArray(data[store])) await db.bulkPut(store, data[store]);
    }
    if (data.settings) {
      await settings.set("activeStoreId", data.settings.activeStoreId);
      await settings.set("shoppingDays", data.settings.shoppingDays || [6, 0]);
    }
    await loadAll(); render();
    toast("Backup restored.");
  } catch (err) { toast("Import failed: " + err.message); }
}

async function resetApp() {
  if (!confirm("Reset TrolleyWise? This clears all your data on this device.")) return;
  for (const store of ["stores", "items", "listItems", "prices", "purchases", "settings"]) await db.clear(store);
  await seedIfEmpty({ SEED_STORES, SEED_CATALOG, DEFAULT_CATEGORY_ORDER });
  await loadAll(); state.tab = "list"; render();
  toast("App reset.");
}

// ---------- install (Add to Home Screen) ----------
async function triggerInstall() {
  if (!deferredInstall) { showInstallInstructions(); return; }
  deferredInstall.prompt();
  try { await deferredInstall.userChoice; } catch (_) {}
  deferredInstall = null;
  render();
}

function showInstallInstructions() {
  const modal = makeModal();
  const steps = isIOS()
    ? `<li>Tap the <b>Share</b> icon (the square with an up-arrow) in Safari.</li>
       <li>Choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li>`
    : `<li>Open your browser menu (⋮ or ⋯).</li>
       <li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Confirm.</li>`;
  modal.body.innerHTML = `<h3>📲 Install TrolleyWise</h3>
    <ol class="howto">${steps}</ol>
    <p class="muted tiny">It then opens full-screen and works offline — no app store, no cost.</p>
    <button class="primary full" id="okBtn">Got it</button>`;
  modal.body.querySelector("#okBtn").addEventListener("click", () => modal.close());
}

function renderInstallCard() {
  const card = document.createElement("section");
  card.className = "card install-card";
  if (isStandalone()) {
    card.innerHTML = `<h3>📲 App installed</h3>
      <p class="muted">You're running TrolleyWise as an app — it works fully offline.</p>`;
    return card;
  }
  card.innerHTML = `<h3>📲 Install the app</h3>
    <p class="muted tiny">Add TrolleyWise to your home screen: full-screen, offline, free.</p>
    <button id="installBtn" class="primary full">Install TrolleyWise</button>`;
  card.querySelector("#installBtn").addEventListener("click", triggerInstall);
  return card;
}

// ---------- cloud sync (optional) ----------
let syncClient = null;
let syncTimer = null;
let flushTimer = null;
const pendingPush = new Map(); // "kind:id" -> { kind, id, data, deleted }

// Queue a local change for upload (no-op if sync is off).
function markDirty(kind, id, data, deleted = false) {
  if (!syncClient) return;
  pendingPush.set(kind + ":" + id, { kind, id, data, deleted });
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flushPush, 1000);
}

async function flushPush() {
  if (!syncClient || !pendingPush.size) return;
  const rows = [...pendingPush.values()];
  pendingPush.clear();
  try { await syncClient.push(rows); }
  catch (e) { rows.forEach((r) => pendingPush.set(r.kind + ":" + r.id, r)); /* retry next time */ }
}

async function syncPull() {
  if (!syncClient) return;
  try {
    const since = await settings.get("syncLastPull", null);
    const rows = await syncClient.pull(since);
    if (!rows.length) return;
    const d = mergeDecisions(rows, state.items, state.listItems);
    for (const it of d.itemPut) { await db.put("items", it); upsertInto(state.items, it); }
    for (const id of d.itemDel) { await db.delete("items", id); removeFrom(state.items, id); }
    for (const li of d.liPut) { await db.put("listItems", li); upsertInto(state.listItems, li); }
    for (const id of d.liDel) { await db.delete("listItems", id); removeFrom(state.listItems, id); }
    if (d.lastPull) await settings.set("syncLastPull", d.lastPull);
    if (d.itemPut.length || d.itemDel.length || d.liPut.length || d.liDel.length) render();
  } catch (e) { /* offline or misconfigured — try again next tick */ }
}

function upsertInto(arr, obj) {
  const i = arr.findIndex((x) => x.id === obj.id);
  if (i >= 0) arr[i] = obj; else arr.push(obj);
}
function removeFrom(arr, id) {
  const i = arr.findIndex((x) => x.id === id);
  if (i >= 0) arr.splice(i, 1);
}

function startSync() {
  stopSync();
  if (!state.sync || !state.sync.on) return;
  syncClient = new Sync(state.sync);
  if (!syncClient.configured) { syncClient = null; return; }
  syncPull();
  syncTimer = setInterval(syncPull, 8000);
}
function stopSync() {
  syncClient = null;
  if (syncTimer) clearInterval(syncTimer);
  syncTimer = null;
}

// Push every local item + list item once (used when first enabling sync).
async function pushAllLocal() {
  if (!syncClient) return;
  for (const it of state.items) markDirty("item", it.id, it);
  for (const li of state.listItems) markDirty("listItem", li.id, li);
  await flushPush();
}

// ---------- scanner + price dialogs ----------
function openScanner() {
  const modal = makeModal();
  if (!barcodeSupported()) {
    modal.body.innerHTML = `<h3>Scanner unavailable</h3>
      <p class="muted">This browser doesn't support live barcode scanning. You can still add items by typing, or enter the barcode below.</p>
      <input id="manualBc" placeholder="Type barcode number"/>
      <button id="bcGo" class="primary">Use barcode</button>`;
    modal.body.querySelector("#bcGo").addEventListener("click", () => {
      const bc = modal.body.querySelector("#manualBc").value.trim();
      modal.close(); if (bc) onBarcode(bc);
    });
    return;
  }
  modal.body.innerHTML = `<h3>Scan a barcode</h3>
    <video id="scanVid" playsinline muted></video>
    <p class="muted tiny center">Point at the product barcode</p>`;
  const vid = modal.body.querySelector("#scanVid");
  const session = startScan(vid, {
    onResult: (value) => { modal.close(); onBarcode(value); },
    onError: () => { modal.body.innerHTML = `<h3>Camera blocked</h3>
      <p class="muted">Allow camera access in your browser to scan. You can also add items by typing.</p>`; },
  });
  modal.onClose = () => session.stop();
}

async function onBarcode(barcode) {
  const known = state.items.find((i) => i.barcode === barcode);
  if (known) {
    await addToList(known.id);
    toast(`Added ${known.name}.`);
    render();
    openPriceDialog(known.id, { afterScan: true });
  } else {
    const modal = makeModal();
    modal.body.innerHTML = `<h3>New product</h3>
      <p class="muted tiny">Barcode ${esc(barcode)}</p>
      <input id="nName" placeholder="Item name (e.g. Clover milk 2L)"/>
      <select id="nCat">${CATEGORIES.map((c) => `<option value="${c.id}">${c.icon} ${esc(c.name)}</option>`).join("")}</select>
      <input id="nPrice" type="number" inputmode="decimal" step="0.01" placeholder="Shelf price (optional)"/>
      <button id="nSave" class="primary">Add to list</button>`;
    modal.body.querySelector("#nSave").addEventListener("click", async () => {
      const name = modal.body.querySelector("#nName").value.trim();
      if (!name) { toast("Give it a name."); return; }
      const cat = modal.body.querySelector("#nCat").value;
      const price = parseFloat(modal.body.querySelector("#nPrice").value);
      const item = await findOrCreateItem(name, { barcode, categoryId: cat });
      await addToList(item.id);
      if (price >= 0 && !isNaN(price)) await setPrice(item.id, state.activeStoreId, price);
      modal.close(); toast(`Added ${name}.`); render();
    });
  }
}

function openPriceDialog(itemId, { afterScan = false } = {}) {
  const it = itemById(itemId); if (!it) return;
  const modal = makeModal();
  modal.body.innerHTML = `<h3>${afterScan ? "Add shelf price" : "Price"} — ${esc(it.name)}</h3>
    <select id="dStore">${state.stores.map((s) => `<option value="${s.id}" ${s.id === state.activeStoreId ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
    <input id="dPrice" type="number" inputmode="decimal" step="0.01" placeholder="R price"/>
    <button id="dScan" class="ghost full">📷 Scan price ticket</button>
    <button id="dSave" class="primary">Save price</button>`;
  setTimeout(() => modal.body.querySelector("#dPrice").focus(), 50);
  modal.body.querySelector("#dScan").addEventListener("click", () =>
    openTicketScanner((price) => { if (price != null) modal.body.querySelector("#dPrice").value = price; }));
  modal.body.querySelector("#dSave").addEventListener("click", async () => {
    const price = parseFloat(modal.body.querySelector("#dPrice").value);
    const storeId = modal.body.querySelector("#dStore").value;
    if (!(price >= 0)) { toast("Enter a price."); return; }
    await setPrice(itemId, storeId, price);
    modal.close(); toast("Price saved."); render();
  });
}

// Live camera capture → OCR the price ticket. Calls onPrice(number|null).
function openTicketScanner(onPrice) {
  const modal = makeModal();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    modal.body.innerHTML = `<h3>Camera unavailable</h3>
      <p class="muted">This device can't open the camera here. Type the price instead.</p>`;
    return;
  }
  modal.body.innerHTML = `<h3>Scan price ticket</h3>
    <video id="tkVid" playsinline muted></video>
    <button id="tkCap" class="primary full">Capture price</button>
    <p class="muted tiny center">Fill the frame with the price, then tap Capture.</p>`;
  const vid = modal.body.querySelector("#tkVid");
  let stream = null;
  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      vid.srcObject = stream; await vid.play();
    } catch (_) {
      modal.body.innerHTML = `<h3>Camera blocked</h3><p class="muted">Allow camera access to scan, or type the price.</p>`;
    }
  })();
  const stop = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); };
  modal.onClose = stop;
  modal.body.querySelector("#tkCap").addEventListener("click", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = vid.videoWidth || 640;
    canvas.height = vid.videoHeight || 480;
    canvas.getContext("2d").drawImage(vid, 0, 0, canvas.width, canvas.height);
    stop();
    modal.body.innerHTML = `<h3>Reading price…</h3>
      <div class="progress"><div class="progress-fill" id="ocrBar" style="width:8%"></div></div>
      <p class="muted tiny center">First scan downloads the OCR engine once, then works offline.</p>`;
    try {
      const { price } = await recognizePrice(canvas, (p) => {
        const bar = modal.body.querySelector("#ocrBar");
        if (bar) bar.style.width = Math.max(8, Math.round(p * 100)) + "%";
      });
      modal.close();
      if (price != null) { onPrice(price); toast(`Read R ${price.toFixed(2)} — check it's right.`); }
      else { onPrice(null); toast("Couldn't read a price — type it in."); }
    } catch (err) {
      modal.body.innerHTML = `<h3>Scan failed</h3><p class="muted">${esc(err.message)}</p>
        <button class="primary full" id="tkClose">OK</button>`;
      modal.body.querySelector("#tkClose").addEventListener("click", () => modal.close());
    }
  });
}

// ---------- small UI helpers ----------
function emptyState(title, sub) {
  const d = document.createElement("div");
  d.className = "empty";
  d.innerHTML = `<div class="empty-emoji">🛒</div><h3>${esc(title)}</h3><p class="muted">${esc(sub)}</p>`;
  return d;
}

function makeModal() {
  const overlay = document.createElement("div");
  overlay.className = "overlay";
  overlay.innerHTML = `<div class="modal"><button class="modal-x">✕</button><div class="modal-body"></div></div>`;
  document.body.appendChild(overlay);
  const api = {
    body: overlay.querySelector(".modal-body"),
    onClose: null,
    close() { if (api.onClose) api.onClose(); overlay.remove(); },
  };
  overlay.querySelector(".modal-x").addEventListener("click", () => api.close());
  overlay.addEventListener("click", (e) => { if (e.target === overlay) api.close(); });
  return api;
}

let toastTimer = null;
function toast(msg) {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

// ---------- boot ----------
async function boot() {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; render(); });
  window.addEventListener("appinstalled", () => { deferredInstall = null; toast("Installed — open it from your home screen."); render(); });
  await seedIfEmpty({ SEED_STORES, SEED_CATALOG, DEFAULT_CATEGORY_ORDER });
  await loadAll();
  render();
  startSync();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncPull(); });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}
boot();
