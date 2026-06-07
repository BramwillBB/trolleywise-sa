// On-device "intelligence" for TrolleyWise. No LLM, no network, no cost —
// just statistics over the user's own purchase history.

const DAY = 86400000;

// Median of an array of numbers.
function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Compute purchase intervals (in days) for one item from its purchase records.
function intervalsForItem(purchases) {
  const times = purchases.map((p) => p.purchasedAt).sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < times.length; i++) gaps.push((times[i] - times[i - 1]) / DAY);
  return gaps;
}

// Build a per-item profile: how often it's bought and when it's next due.
export function buildProfiles(items, purchases) {
  const byItem = new Map();
  for (const p of purchases) {
    if (!byItem.has(p.itemId)) byItem.set(p.itemId, []);
    byItem.get(p.itemId).push(p);
  }
  return items.map((item) => {
    const ps = byItem.get(item.id) || [];
    const gaps = intervalsForItem(ps);
    const observed = median(gaps);
    // Fall back to the seeded cadence hint until we have ≥2 purchases.
    const cadence = observed != null ? observed : (item.cadenceDays || null);
    const lastBoughtAt = ps.length
      ? Math.max(...ps.map((p) => p.purchasedAt))
      : item.lastBoughtAt || null;

    // "Repetitive / weekly" = bought regularly on a short cycle, seen enough times.
    const isWeekly = cadence != null && cadence <= 9 && ps.length >= 3;
    // "Repetitive" more broadly = a stable recurring item.
    const isRepetitive = ps.length >= 3 && cadence != null && cadence <= 35;

    let dueInDays = null, due = false;
    if (cadence != null && lastBoughtAt) {
      const next = lastBoughtAt + cadence * DAY;
      dueInDays = Math.round((next - Date.now()) / DAY);
      due = Date.now() >= lastBoughtAt + cadence * 0.9 * DAY; // 90% through the cycle
    }
    return {
      item, purchaseCount: ps.length, cadence, lastBoughtAt,
      isWeekly, isRepetitive, dueInDays, due,
    };
  });
}

// Items the app thinks should be replenished now (due or weekly), most-overdue first.
export function replenishmentSuggestions(profiles, excludeItemIds = new Set()) {
  return profiles
    .filter((p) => (p.due || p.isWeekly) && !excludeItemIds.has(p.item.id))
    .sort((a, b) => (a.dueInDays ?? 999) - (b.dueInDays ?? 999));
}

// Latest known price for an item at a store.
export function latestPrice(prices, itemId, storeId) {
  const matches = prices
    .filter((p) => p.itemId === itemId && p.storeId === storeId)
    .sort((a, b) => b.capturedAt - a.capturedAt);
  return matches[0] || null;
}

// Cheapest store for a given item across all recorded prices.
export function cheapestStore(prices, itemId) {
  const latestPer = new Map();
  for (const p of prices.filter((x) => x.itemId === itemId)) {
    const cur = latestPer.get(p.storeId);
    if (!cur || p.capturedAt > cur.capturedAt) latestPer.set(p.storeId, p);
  }
  let best = null;
  for (const p of latestPer.values()) if (!best || p.price < best.price) best = p;
  return best;
}

// Compare the whole shopping list across every store: total + how many prices are known.
export function basketComparison(listItems, items, prices, stores) {
  const itemById = new Map(items.map((i) => [i.id, i]));
  return stores
    .map((store) => {
      let total = 0, known = 0;
      for (const li of listItems) {
        const lp = latestPrice(prices, li.itemId, store.id);
        if (lp) { total += lp.price * (li.qty || 1); known++; }
      }
      return {
        store, total, known, missing: listItems.length - known,
        complete: known === listItems.length && listItems.length > 0,
      };
    })
    .sort((a, b) => {
      // Stores with full pricing first, then cheapest.
      if (a.complete !== b.complete) return a.complete ? -1 : 1;
      return a.total - b.total;
    });
}

// Should we nudge the user that today is a shopping day?
export function isShoppingDay(shoppingDays, date = new Date()) {
  return Array.isArray(shoppingDays) && shoppingDays.includes(date.getDay());
}
