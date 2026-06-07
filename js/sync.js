// Optional cloud sync for a shared household list. Dependency-free: talks raw
// PostgREST (Supabase's REST API) over fetch. The app stays 100% functional offline
// without this — sync only activates when the user supplies their own free Supabase
// project URL + anon key + a household code. Nothing is hosted or paid for by the app.

const TABLE = "trolleywise_sync";

export class Sync {
  constructor({ url, key, household }) {
    this.url = (url || "").replace(/\/+$/, "");
    this.key = key || "";
    this.household = household || "";
  }
  get configured() { return !!(this.url && this.key && this.household); }

  _headers(extra = {}) {
    return {
      apikey: this.key,
      Authorization: `Bearer ${this.key}`,
      "x-household": this.household, // used by the row-level-security policy
      "Content-Type": "application/json",
      ...extra,
    };
  }

  // Cheap call to validate the URL/key/policy are set up correctly.
  async test() {
    const res = await fetch(`${this.url}/rest/v1/${TABLE}?select=id&limit=1`, { headers: this._headers() });
    if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
    return true;
  }

  // Upsert a batch of rows. updated_at is set server-side by a trigger.
  async push(rows) {
    if (!rows || !rows.length) return;
    const payload = rows.map((r) => ({
      household: this.household, kind: r.kind, id: r.id,
      data: r.data ?? null, deleted: !!r.deleted,
    }));
    const res = await fetch(`${this.url}/rest/v1/${TABLE}`, {
      method: "POST",
      headers: this._headers({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`push ${res.status}: ${await res.text()}`);
  }

  // Pull everything changed since the given ISO timestamp (or all if null).
  async pull(sinceISO) {
    const since = sinceISO ? `&updated_at=gt.${encodeURIComponent(sinceISO)}` : "";
    const res = await fetch(
      `${this.url}/rest/v1/${TABLE}?select=*&order=updated_at.asc${since}`,
      { headers: this._headers() }
    );
    if (!res.ok) throw new Error(`pull ${res.status}: ${await res.text()}`);
    return res.json();
  }
}

// Pure merge logic (last-write-wins) — decides what to change locally given pulled rows.
// Kept side-effect-free so it can be unit-tested without a network or database.
export function mergeDecisions(rows, localItems, localListItems) {
  const itemMap = new Map(localItems.map((i) => [i.id, i]));
  const liMap = new Map(localListItems.map((l) => [l.id, l]));
  const out = { itemPut: [], itemDel: [], liPut: [], liDel: [], lastPull: null };
  for (const r of rows) {
    const t = Date.parse(r.updated_at);
    if (out.lastPull === null || t > Date.parse(out.lastPull)) out.lastPull = r.updated_at;
    if (r.kind === "item") {
      const local = itemMap.get(r.id);
      const lt = local ? local.updatedAt || 0 : 0;
      if (r.deleted) { if (local) out.itemDel.push(r.id); }
      else if (t >= lt && r.data) out.itemPut.push({ ...r.data, id: r.id, updatedAt: t });
    } else if (r.kind === "listItem") {
      const local = liMap.get(r.id);
      const lt = local ? local.updatedAt || 0 : 0;
      if (r.deleted) { if (local) out.liDel.push(r.id); }
      else if (t >= lt && r.data) out.liPut.push({ ...r.data, id: r.id, updatedAt: t });
    }
  }
  return out;
}

// The SQL a user runs once in their Supabase project (shown in the app + README).
export const SETUP_SQL = `-- TrolleyWise sync: run once in Supabase → SQL Editor
create table if not exists trolleywise_sync (
  household text not null,
  kind text not null,
  id text not null,
  data jsonb,
  deleted boolean default false,
  updated_at timestamptz default now(),
  primary key (household, kind, id)
);

-- keep updated_at server-authoritative
create or replace function trolleywise_touch() returns trigger as $$
begin new.updated_at = now(); return new; end; $$ language plpgsql;
drop trigger if exists trolleywise_touch_trg on trolleywise_sync;
create trigger trolleywise_touch_trg before insert or update
  on trolleywise_sync for each row execute function trolleywise_touch();

-- row-level security: a device only sees rows for the household code it sends
alter table trolleywise_sync enable row level security;
drop policy if exists household_access on trolleywise_sync;
create policy household_access on trolleywise_sync for all to anon
  using (household = current_setting('request.headers', true)::json->>'x-household')
  with check (household = current_setting('request.headers', true)::json->>'x-household');`;
