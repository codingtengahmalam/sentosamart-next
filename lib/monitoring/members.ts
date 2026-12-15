import { sql } from "drizzle-orm";

import { businessDayOf, type BusinessDay } from "@/lib/business-day";

import type { ActingUser, MonitoringContext } from "./context";
import { cursorRows } from "./cursor";
import { liveStoresIn, type LocationFilter, type VisibleStore } from "./scope";

/** A Member who joined within this many days is a New Member (glossary). */
export const NEW_MEMBER_DAYS = 30;
/** A Member whose Last Activity is within this many days is Active; older is Inactive. */
export const ACTIVE_MEMBER_DAYS = 60;

export type MemberFilter = LocationFilter & {
  /** The moment the figures are looked at; the windows count Business Days back from its Business Day. */
  now: Date;
};

export type MemberCounts = { newMembers: number; active: number; inactive: number; total: number };

export type HomeStoreMembers = MemberCounts & {
  storeId: number;
  storeCode: string;
  storeName: string;
  regionId: number;
  regionName: string;
};

const ids = (stores: VisibleStore[]) => sql.join(
  stores.map((s) => sql`${s.id}::int`),
  sql`, `,
);

/**
 * Members with their Last Activity: the later of their last Member Sale at
 * any Store (up to `now`) and their join date. Returns and voids are not
 * purchases. Members who joined after `now`'s Business Day are left out.
 */
function membersWithActivity(stores: VisibleStore[], now: Date, today: BusinessDay) {
  return sql`
    select m.card_no, m.name, m.phone, m.join_date, m.home_store_id, lp.last_purchase,
      greatest(m.join_date, lp.last_purchase) as last_activity
    from members m
    left join lateral (
      select max(l.business_day) as last_purchase
      from sale_lines l
      where l.member_card_no = m.card_no and l.type = 'sale' and l.sold_at <= ${now.toISOString()}::timestamptz
    ) lp on true
    where m.home_store_id in (${ids(stores)}) and m.join_date <= ${today}::date
  `;
}

type CountRow = { home_store_id: number; new: string; active: string; inactive: string };

async function countsByHomeStore(ctx: MonitoringContext, stores: VisibleStore[], now: Date) {
  const today = businessDayOf(now);
  const result = await ctx.db.execute<CountRow>(sql`
    with m as (${membersWithActivity(stores, now, today)})
    select home_store_id,
      count(*) filter (where join_date >= ${today}::date - ${NEW_MEMBER_DAYS}::int) as new,
      count(*) filter (where join_date < ${today}::date - ${NEW_MEMBER_DAYS}::int
        and last_activity >= ${today}::date - ${ACTIVE_MEMBER_DAYS}::int) as active,
      count(*) filter (where last_activity < ${today}::date - ${ACTIVE_MEMBER_DAYS}::int) as inactive
    from m
    group by home_store_id
  `);
  return new Map(result.rows.map((r) => [Number(r.home_store_id), r]));
}

/**
 * New, Active and Inactive Members whose Home Store is one of `stores`, as
 * they stood at `now` (the Report counts them at the end of its range). The
 * caller has already applied the user's scope.
 */
export async function memberCountsAt(ctx: MonitoringContext, stores: VisibleStore[], now: Date): Promise<MemberCounts> {
  const totals: MemberCounts = { newMembers: 0, active: 0, inactive: 0, total: 0 };
  if (stores.length === 0) return totals;
  for (const r of (await countsByHomeStore(ctx, stores, now)).values()) {
    totals.newMembers += Number(r.new);
    totals.active += Number(r.active);
    totals.inactive += Number(r.inactive);
  }
  totals.total = totals.newMembers + totals.active + totals.inactive;
  return totals;
}

/**
 * New, Active and Inactive Members per Home Store (glossary): New Members,
 * who joined within the last 30 days, are counted apart; of the others,
 * Active Members have Last Activity within 60 days and Inactive Members
 * longer ago. Windows are WIB Business Days (ADR 0003).
 */
export async function membersByHomeStore(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: MemberFilter,
): Promise<{ rows: HomeStoreMembers[]; totals: MemberCounts }> {
  const live = await liveStoresIn(ctx, user, filter);
  const totals: MemberCounts = { newMembers: 0, active: 0, inactive: 0, total: 0 };
  if (live.length === 0) return { rows: [], totals };
  const byStore = await countsByHomeStore(ctx, live, filter.now);
  const rows = [...live]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((store) => {
      const r = byStore.get(store.id);
      const newMembers = Number(r?.new ?? 0);
      const active = Number(r?.active ?? 0);
      const inactive = Number(r?.inactive ?? 0);
      return {
        storeId: store.id,
        storeCode: store.code,
        storeName: store.name,
        regionId: store.regionId,
        regionName: store.regionName,
        newMembers,
        active,
        inactive,
        total: newMembers + active + inactive,
      };
    });
  for (const row of rows) {
    totals.newMembers += row.newMembers;
    totals.active += row.active;
    totals.inactive += row.inactive;
    totals.total += row.total;
  }
  return { rows, totals };
}

export type InactiveMember = {
  cardNo: string;
  name: string;
  phone: string;
  homeStoreId: number;
  homeStoreName: string;
  /** Business Day of the last Member Sale we hold, if any. */
  lastPurchase: BusinessDay | null;
  lastActivity: BusinessDay;
  /** Business Days since Last Activity. */
  daysInactive: number;
};

type InactiveRow = {
  card_no: string;
  name: string;
  phone: string;
  home_store_id: number;
  last_purchase: string | null;
  last_activity: string;
  days: number;
};

/** The Inactive Members of the Stores matching the search, most recently active first. */
function inactiveMembersQuery(live: VisibleStore[], filter: MemberFilter & { search?: string }) {
  const today = businessDayOf(filter.now);
  const search = filter.search?.trim() ?? "";
  const digits = search.replace(/\D/g, "");
  const matches = search
    ? sql`and (m.name ilike ${`%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`}
        ${digits.length > 0 ? sql`or regexp_replace(m.phone, '\\D', '', 'g') like ${`%${digits}%`}` : sql``})`
    : sql``;
  return sql`
    with m as (${membersWithActivity(live, filter.now, today)})
    select m.card_no, m.name, m.phone, m.home_store_id, m.last_purchase::text, m.last_activity::text,
      (${today}::date - m.last_activity) as days
    from m
    where m.last_activity < ${today}::date - ${ACTIVE_MEMBER_DAYS}::int ${matches}
    order by m.last_activity desc, m.name, m.card_no
  `;
}

const toInactiveMember = (names: Map<number, string>) => (r: InactiveRow): InactiveMember => ({
  cardNo: r.card_no,
  name: r.name,
  phone: r.phone,
  homeStoreId: Number(r.home_store_id),
  homeStoreName: names.get(Number(r.home_store_id)) ?? "",
  lastPurchase: r.last_purchase,
  lastActivity: r.last_activity,
  daysInactive: Number(r.days),
});

/**
 * Inactive Members of the Home Stores in scope, most recently active first.
 * `search` matches part of the name (any case) or of the phone number
 * (digits only, so "0857-2210" finds "0857 2210 6684").
 */
export async function listInactiveMembers(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: MemberFilter & { search?: string },
  options: { limit?: number } = {},
): Promise<{ total: number; rows: InactiveMember[] }> {
  const live = await liveStoresIn(ctx, user, filter);
  if (live.length === 0) return { total: 0, rows: [] };
  const query = inactiveMembersQuery(live, filter);
  const [counted, result] = await Promise.all([
    ctx.db.execute<{ total: string }>(sql`select count(*) as total from (${query}) q`),
    ctx.db.execute<InactiveRow>(
      options.limit !== undefined ? sql`select * from (${query}) q limit ${options.limit}` : query,
    ),
  ]);
  const names = new Map(live.map((s) => [s.id, s.name]));
  return { total: Number(counted.rows[0]?.total ?? 0), rows: result.rows.map(toInactiveMember(names)) };
}

/**
 * The same list as `listInactiveMembers`, every row, streamed from a database
 * cursor (the export of the list).
 */
export async function streamInactiveMembers(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: MemberFilter & { search?: string },
): Promise<{ total: number; batches: AsyncIterable<InactiveMember[]> }> {
  const live = await liveStoresIn(ctx, user, filter);
  if (live.length === 0) return { total: 0, batches: (async function* () {})() };
  const query = inactiveMembersQuery(live, filter);
  const counted = await ctx.db.execute<{ total: string }>(sql`select count(*) as total from (${query}) q`);
  const names = new Map(live.map((s) => [s.id, s.name]));
  const map = toInactiveMember(names);
  async function* batches() {
    for await (const rows of cursorRows<InactiveRow>(ctx, query)) yield rows.map(map);
  }
  return { total: Number(counted.rows[0]?.total ?? 0), batches: batches() };
}

export type ShareRow = {
  id: number;
  name: string;
  /** Member Sales ÷ Net Sales; null without Net Sales. */
  share: number | null;
  netSales: number;
  memberNetSales: number;
};

export type MemberShare = {
  /** Only for all-Store roles; undefined for a Regional or Store Manager. */
  national?: number | null;
  regions: ShareRow[];
  stores: ShareRow[];
};

const ratio = (part: number, whole: number) => (whole === 0 ? null : part / whole);

/**
 * Member Share (Member Sales ÷ Net Sales) per Store, per Region and
 * nationally, for sales from `range.start` up to `range.end`. The national
 * figure is given to all-Store roles only.
 */
export async function memberShare(
  ctx: MonitoringContext,
  user: ActingUser,
  filter: LocationFilter & { range: { start: Date; end: Date } },
): Promise<MemberShare> {
  const live = await liveStoresIn(ctx, user, filter);
  const national = user.scope.kind === "all";
  if (live.length === 0) return { ...(national ? { national: null } : {}), regions: [], stores: [] };
  const result = await ctx.db.execute<{ store_id: number; net: string; member_net: string }>(sql`
    select l.store_id,
      coalesce(sum(l.net_amount), 0) as net,
      coalesce(sum(l.net_amount) filter (where l.member_card_no is not null), 0) as member_net
    from sale_lines l
    where l.store_id in (${ids(live)})
      and l.sold_at >= ${filter.range.start.toISOString()}::timestamptz
      and l.sold_at < ${filter.range.end.toISOString()}::timestamptz
    group by l.store_id
  `);
  const sums = new Map(result.rows.map((r) => [Number(r.store_id), { net: Number(r.net), member: Number(r.member_net) }]));
  const row = (id: number, name: string, net: number, member: number): ShareRow => ({
    id,
    name,
    share: ratio(member, net),
    netSales: net,
    memberNetSales: member,
  });

  const stores = [...live]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((s) => row(s.id, s.name, sums.get(s.id)?.net ?? 0, sums.get(s.id)?.member ?? 0));
  const regionMap = new Map<number, { name: string; net: number; member: number }>();
  for (const s of live) {
    const entry = regionMap.get(s.regionId) ?? { name: s.regionName, net: 0, member: 0 };
    entry.net += sums.get(s.id)?.net ?? 0;
    entry.member += sums.get(s.id)?.member ?? 0;
    regionMap.set(s.regionId, entry);
  }
  const regions = [...regionMap.entries()]
    .map(([id, r]) => row(id, r.name, r.net, r.member))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!national) return { regions, stores };
  // The national figure covers every Store, whatever Region or Store is picked.
  const all =
    filter.regionId === undefined && filter.storeId === undefined
      ? regions
      : (await memberShare(ctx, user, { range: filter.range })).regions;
  const net = all.reduce((sum, r) => sum + r.netSales, 0);
  const member = all.reduce((sum, r) => sum + r.memberNetSales, 0);
  return { national: ratio(member, net), regions, stores };
}
