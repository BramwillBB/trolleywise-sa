// Minimal promise-based IndexedDB wrapper. This is the app's "database" —
// it lives on the device, works offline, and costs nothing to run.

const DB_NAME = "trolleywise";
const DB_VERSION = 1;

// Object stores and their indexes.
const STORES = {
  stores:    { keyPath: "id", indexes: [] },
  items:     { keyPath: "id", indexes: [["barcode", "barcode", false], ["name", "name", false]] },
  listItems: { keyPath: "id", indexes: [["itemId", "itemId", false]] },
  prices:    { keyPath: "id", indexes: [["itemId", "itemId", false], ["storeId", "storeId", false]] },
  purchases: { keyPath: "id", indexes: [["itemId", "itemId", false]] },
  settings:  { keyPath: "key", indexes: [] },
};

let _db = null;

export function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      for (const [name, cfg] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) {
          const os = db.createObjectStore(name, { keyPath: cfg.keyPath });
          for (const [idxName, keyPath, unique] of cfg.indexes) {
            os.createIndex(idxName, keyPath, { unique });
          }
        }
      }
    };
    req.onsuccess = () => { _db = req.result; resolve(_db); };
    req.onerror = () => reject(req.error);
  });
}

function tx(store, mode = "readonly") {
  return openDB().then((db) => db.transaction(store, mode).objectStore(store));
}

function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const db = {
  async all(store) {
    return reqToPromise((await tx(store)).getAll());
  },
  async get(store, key) {
    return reqToPromise((await tx(store)).get(key));
  },
  async put(store, value) {
    await reqToPromise((await tx(store, "readwrite")).put(value));
    return value;
  },
  async bulkPut(store, values) {
    const os = await tx(store, "readwrite");
    await Promise.all(values.map((v) => reqToPromise(os.put(v))));
    return values;
  },
  async delete(store, key) {
    return reqToPromise((await tx(store, "readwrite")).delete(key));
  },
  async clear(store) {
    return reqToPromise((await tx(store, "readwrite")).clear());
  },
  async byIndex(store, indexName, value) {
    const os = await tx(store);
    return reqToPromise(os.index(indexName).getAll(value));
  },
};

// Settings are simple key/value rows.
export const settings = {
  async get(key, fallback = null) {
    const row = await db.get("settings", key);
    return row ? row.value : fallback;
  },
  async set(key, value) {
    return db.put("settings", { key, value });
  },
};

export const uid = () =>
  Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);

// One-time seeding of stores + starter catalog.
export async function seedIfEmpty({ SEED_STORES, SEED_CATALOG, DEFAULT_CATEGORY_ORDER }) {
  const existingStores = await db.all("stores");
  if (existingStores.length === 0) {
    const stores = SEED_STORES.map((s, i) => ({
      id: uid(), branch: "", order: i, categoryOrder: [...DEFAULT_CATEGORY_ORDER], ...s,
    }));
    await db.bulkPut("stores", stores);
    await settings.set("activeStoreId", stores[0].id);
  }
  const existingItems = await db.all("items");
  if (existingItems.length === 0) {
    const items = SEED_CATALOG.map((c) => ({
      id: uid(), barcode: "", lastBoughtAt: null, ...c,
    }));
    await db.bulkPut("items", items);
  }
  if ((await settings.get("shoppingDays")) === null) {
    await settings.set("shoppingDays", [6, 0]); // Sat, Sun (0=Sun..6=Sat)
  }
}
