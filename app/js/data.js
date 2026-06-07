// Seed data for TrolleyWise SA — South African stores, aisle categories, starter catalog.
// All static; no network calls. Editable by the user at runtime (stored in IndexedDB).

// Aisle categories in a sensible default supermarket walking order.
// A store can override the order; this is the global default.
export const CATEGORIES = [
  { id: "fruitveg",   name: "Fruit & Veg",        icon: "🥦" },
  { id: "bakery",     name: "Bakery",             icon: "🍞" },
  { id: "deli",       name: "Deli & Cheese",      icon: "🧀" },
  { id: "meat",       name: "Meat & Poultry",     icon: "🥩" },
  { id: "fish",       name: "Fish",               icon: "🐟" },
  { id: "dairy",      name: "Dairy & Eggs",       icon: "🥚" },
  { id: "frozen",     name: "Frozen",             icon: "🧊" },
  { id: "pantry",     name: "Pantry & Dry Goods", icon: "🥫" },
  { id: "bread",      name: "Rice, Pasta & Mealie",icon: "🍚" },
  { id: "snacks",     name: "Snacks & Sweets",    icon: "🍫" },
  { id: "drinks",     name: "Drinks",             icon: "🥤" },
  { id: "household",  name: "Household & Cleaning",icon: "🧽" },
  { id: "toiletries", name: "Toiletries & Health", icon: "🧼" },
  { id: "baby",       name: "Baby",               icon: "🍼" },
  { id: "pet",        name: "Pet",                icon: "🐾" },
  { id: "other",      name: "Other",              icon: "🛒" },
];

export const DEFAULT_CATEGORY_ORDER = CATEGORIES.map((c) => c.id);

// Popular South African retailers. branch is left blank for the user to set.
export const SEED_STORES = [
  { name: "Checkers",            chain: "Checkers",        color: "#E2231A" },
  { name: "Checkers Hyper",      chain: "Checkers",        color: "#E2231A" },
  { name: "Shoprite",            chain: "Shoprite",        color: "#E2001A" },
  { name: "Pick n Pay",          chain: "Pick n Pay",      color: "#005DAA" },
  { name: "Woolworths",          chain: "Woolworths",      color: "#000000" },
  { name: "SPAR",                chain: "SPAR",            color: "#006E3C" },
  { name: "Food Lover's Market", chain: "Food Lover's",    color: "#7AB800" },
  { name: "Makro",               chain: "Makro",           color: "#0033A0" },
  { name: "Game",                chain: "Game",            color: "#E2001A" },
  { name: "Boxer",               chain: "Boxer",           color: "#D81F26" },
  { name: "OK Foods",            chain: "OK",              color: "#ED1C24" },
  { name: "Cambridge Food",      chain: "Cambridge",       color: "#00843D" },
  { name: "Clicks",              chain: "Clicks",          color: "#E5007E" },
  { name: "Dis-Chem",            chain: "Dis-Chem",        color: "#00A859" },
];

// A small starter catalog of common SA grocery items so the app is useful on day one.
// cadenceDays is a hint for replenishment until real purchase history accumulates.
export const SEED_CATALOG = [
  { name: "Full cream milk 2L",    categoryId: "dairy",     unit: "ea", cadenceDays: 5 },
  { name: "Large white bread",     categoryId: "bakery",    unit: "ea", cadenceDays: 3 },
  { name: "Eggs (dozen)",          categoryId: "dairy",     unit: "ea", cadenceDays: 7 },
  { name: "Maize meal 2.5kg",      categoryId: "bread",     unit: "ea", cadenceDays: 14 },
  { name: "Rice 2kg",              categoryId: "bread",     unit: "ea", cadenceDays: 21 },
  { name: "Bananas",               categoryId: "fruitveg",  unit: "kg", cadenceDays: 7 },
  { name: "Tomatoes 1kg",          categoryId: "fruitveg",  unit: "kg", cadenceDays: 7 },
  { name: "Onions 2kg",            categoryId: "fruitveg",  unit: "kg", cadenceDays: 14 },
  { name: "Potatoes 2kg",          categoryId: "fruitveg",  unit: "kg", cadenceDays: 14 },
  { name: "Chicken braai pack",    categoryId: "meat",      unit: "kg", cadenceDays: 7 },
  { name: "Beef mince 1kg",        categoryId: "meat",      unit: "kg", cadenceDays: 10 },
  { name: "Cheddar cheese 800g",   categoryId: "deli",      unit: "ea", cadenceDays: 14 },
  { name: "Butter 500g",           categoryId: "dairy",     unit: "ea", cadenceDays: 21 },
  { name: "Sugar 2.5kg",           categoryId: "pantry",    unit: "ea", cadenceDays: 30 },
  { name: "Sunflower oil 2L",      categoryId: "pantry",    unit: "ea", cadenceDays: 30 },
  { name: "Tea bags (100)",        categoryId: "pantry",    unit: "ea", cadenceDays: 30 },
  { name: "Coffee 250g",           categoryId: "pantry",    unit: "ea", cadenceDays: 30 },
  { name: "Washing powder 2kg",    categoryId: "household", unit: "ea", cadenceDays: 30 },
  { name: "Dishwashing liquid",    categoryId: "household", unit: "ea", cadenceDays: 30 },
  { name: "Toilet paper (9s)",     categoryId: "household", unit: "ea", cadenceDays: 21 },
  { name: "Toothpaste",            categoryId: "toiletries",unit: "ea", cadenceDays: 45 },
  { name: "Coca-Cola 2L",          categoryId: "drinks",    unit: "ea", cadenceDays: 7 },
];

export const categoryById = (id) =>
  CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
