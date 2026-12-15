import { isNull, sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { user } from "./auth-schema";

export * from "./auth-schema";

export const regions = pgTable("regions", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
});

/** Glossary: Not Connected Store, (connected) Store, Deactivated Store. */
export const storeStatus = pgEnum("store_status", [
  "not_connected",
  "connected",
  "deactivated",
]);

export const stores = pgTable("stores", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  code: text().notNull().unique(),
  name: text().notNull(),
  regionId: integer()
    .notNull()
    .references(() => regions.id),
  status: storeStatus().notNull().default("not_connected"),
  /** Base URL of the Store's own Store System (ADR 0002). */
  storeSystemUrl: text().notNull(),
  /** Write-only: sent to the Store System, never shown or returned after saving. */
  accessToken: text().notNull(),
  /** First successful Pull; from then on the Region is locked. */
  connectedAt: timestamp({ withTimezone: true }),
  deactivatedAt: timestamp({ withTimezone: true }),
  /** When the Store was added ("Toko baru, ditambahkan …"). */
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Product categories, as accepted in docs/design/README.md. */
export const productCategory = pgEnum("product_category", [
  "Sembako",
  "Minuman",
  "Makanan ringan",
  "Susu dan olahan",
  "Kebutuhan rumah",
  "Perawatan diri",
  "Lainnya",
]);

/** The catalog: filled by the seeder only, no CRUD screen. */
export const products = pgTable("products", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  code: text().notNull().unique(),
  name: text().notNull(),
  category: productCategory().notNull(),
});

/** The five roles of the spec. Each user has exactly one (lib/roles.ts). */
export const role = pgEnum("role", [
  "admin",
  "bi_lead",
  "bi_analyst",
  "regional_manager",
  "store_manager",
]);

/**
 * A user's role and Location Scope. The scope follows from the role: a
 * Regional Manager has exactly one Region, a Store Manager exactly one Store,
 * every other role sees all Stores.
 */
export const userAccess = pgTable(
  "user_access",
  {
    userId: text()
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    role: role().notNull(),
    regionId: integer().references(() => regions.id),
    storeId: integer().references(() => stores.id),
    lastVisitAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    check(
      "user_access_scope_matches_role",
      sql`((${t.role} = 'regional_manager') = (${t.regionId} is not null)) and ((${t.role} = 'store_manager') = (${t.storeId} is not null))`,
    ),
  ],
);

/** What a Pull reads from a Store System. */
export const pullKind = pgEnum("pull_kind", ["sales", "stock", "members"]);

export const pullOutcome = pgEnum("pull_outcome", ["success", "failed"]);

/**
 * One Pull of one Store, at a Reference Time, with its outcome. A Store's last
 * successful Pull per kind is the latest Reference Time with outcome success.
 */
export const pulls = pgTable(
  "pulls",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    storeId: integer()
      .notNull()
      .references(() => stores.id),
    kind: pullKind().notNull(),
    referenceTime: timestamp({ withTimezone: true }).notNull(),
    outcome: pullOutcome().notNull(),
    error: text(),
    /** Records received (sale lines, stock rows or Members). */
    recordCount: integer().notNull().default(0),
    /** Wall-clock time the outcome was recorded (audit only; rules use the Reference Time). */
    recordedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("pulls_store_kind_reference_time_idx").on(t.storeId, t.kind, t.referenceTime)],
);

export const saleLineType = pgEnum("sale_line_type", ["sale", "return", "void"]);

/**
 * Sale lines as the Store System reports them. Identified by Store +
 * transaction number + line number, so re-pulling a window is idempotent.
 * Net Sales is the sum of `net_amount` (returns and voids are negative).
 */
export const saleLines = pgTable(
  "sale_lines",
  {
    storeId: integer()
      .notNull()
      .references(() => stores.id),
    transactionNo: text().notNull(),
    lineNo: integer().notNull(),
    soldAt: timestamp({ withTimezone: true }).notNull(),
    /** The WIB Business Day of `sold_at` (ADR 0003). */
    businessDay: date().notNull(),
    type: saleLineType().notNull(),
    productId: integer()
      .notNull()
      .references(() => products.id),
    quantity: integer().notNull(),
    /** Rupiah including PPN, after discounts. */
    netAmount: integer().notNull(),
    memberCardNo: text(),
  },
  (t) => [
    primaryKey({ columns: [t.storeId, t.transactionNo, t.lineNo] }),
    index("sale_lines_store_day_idx").on(t.storeId, t.businessDay),
    index("sale_lines_store_sold_at_idx").on(t.storeId, t.soldAt),
    index("sale_lines_day_idx").on(t.businessDay),
    index("sale_lines_member_card_idx").on(t.memberCardNo),
  ],
);

/**
 * A Store's current stock per Batch, as of its last successful stock Pull
 * (replaced by every stock Pull).
 */
export const stockBatches = pgTable(
  "stock_batches",
  {
    storeId: integer()
      .notNull()
      .references(() => stores.id),
    productId: integer()
      .notNull()
      .references(() => products.id),
    batchNo: text().notNull(),
    quantity: integer().notNull(),
    expiryDate: date().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.storeId, t.productId, t.batchNo] }),
    index("stock_batches_expiry_idx").on(t.expiryDate),
  ],
);

/**
 * The total quantity per product seen by one stock Pull. Decides Carried
 * Product, "carried during a period", and Stockout start and end.
 */
export const stockObservations = pgTable(
  "stock_observations",
  {
    pullId: integer()
      .notNull()
      .references(() => pulls.id),
    storeId: integer()
      .notNull()
      .references(() => stores.id),
    productId: integer()
      .notNull()
      .references(() => products.id),
    observedAt: timestamp({ withTimezone: true }).notNull(),
    quantity: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.pullId, t.productId] }),
    index("stock_observations_store_product_idx").on(t.storeId, t.productId, t.observedAt),
  ],
);

/** Glossary: Carried Product. Recorded the first time a stock Pull sees it above zero. */
export const carriedProducts = pgTable(
  "carried_products",
  {
    storeId: integer()
      .notNull()
      .references(() => stores.id),
    productId: integer()
      .notNull()
      .references(() => products.id),
    firstCarriedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.storeId, t.productId] })],
);

/**
 * Glossary: Stockout. From the first stock Pull that sees a Carried Product
 * at zero until the first that sees it above zero. At most one open per
 * Store and product.
 */
export const stockouts = pgTable(
  "stockouts",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    storeId: integer()
      .notNull()
      .references(() => stores.id),
    productId: integer()
      .notNull()
      .references(() => products.id),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    endedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex("stockouts_one_open_idx").on(t.storeId, t.productId).where(isNull(t.endedAt)),
    index("stockouts_started_at_idx").on(t.startedAt),
  ],
);

/**
 * Glossary: Late Period. Opened by a Late Store check at its Reference Time;
 * closed by the next successful Pull that brings the Store back within
 * 2 hours. At most one open per Store.
 */
export const latePeriods = pgTable(
  "late_periods",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    storeId: integer()
      .notNull()
      .references(() => stores.id),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    /** The oldest last successful Pull (across kinds) when it opened; null if a kind was never pulled. */
    lastSuccessAt: timestamp({ withTimezone: true }),
    endedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex("late_periods_one_open_idx").on(t.storeId).where(isNull(t.endedAt)),
    index("late_periods_store_started_idx").on(t.storeId, t.startedAt),
  ],
);

export const alertKind = pgEnum("alert_kind", ["stockout", "sales_drop", "late_store"]);

/**
 * Glossary: Alert. Recorded against its occurrence (`occurrence` is unique),
 * so each occurrence is emailed once. Recorded even when nobody receives it.
 */
export const alerts = pgTable(
  "alerts",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    kind: alertKind().notNull(),
    /** e.g. `stockout:42`; one Alert per occurrence. */
    occurrence: text().notNull().unique(),
    storeId: integer()
      .notNull()
      .references(() => stores.id),
    productId: integer().references(() => products.id),
    stockoutId: integer().references(() => stockouts.id),
    latePeriodId: integer().references(() => latePeriods.id),
    /** The Reference Time of the action that raised it. */
    raisedAt: timestamp({ withTimezone: true }).notNull(),
    /** The figures the email showed. */
    details: jsonb().$type<Record<string, unknown>>(),
  },
  (t) => [index("alerts_store_raised_at_idx").on(t.storeId, t.raisedAt)],
);

export const alertDeliveryOutcome = pgEnum("alert_delivery_outcome", ["sent", "failed"]);

/** One email of an Alert to one recipient. */
export const alertRecipients = pgTable(
  "alert_recipients",
  {
    alertId: integer()
      .notNull()
      .references(() => alerts.id),
    userId: text().references(() => user.id, { onDelete: "set null" }),
    name: text().notNull(),
    email: text().notNull(),
    outcome: alertDeliveryOutcome().notNull(),
    error: text(),
  },
  (t) => [primaryKey({ columns: [t.alertId, t.email] })],
);

/**
 * Members, as their Home Store's Store System last sent them. A card number
 * identifies one Member at every Store. Last Activity is not stored: it is
 * derived from Member Sales at any Store and the join date.
 */
export const members = pgTable(
  "members",
  {
    cardNo: text().primaryKey(),
    name: text().notNull(),
    phone: text().notNull(),
    joinDate: date().notNull(),
    homeStoreId: integer()
      .notNull()
      .references(() => stores.id),
    /** Reference Time of the Pull that last wrote this Member. */
    pulledAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index("members_home_store_idx").on(t.homeStoreId)],
);

export const reportCadence = pgEnum("report_cadence", ["daily", "weekly", "monthly"]);
export const reportScopeKind = pgEnum("report_scope_kind", ["all", "region", "store"]);

/**
 * Glossary: Scheduled Report. Cadence, scope and recipients; each run is
 * started by hand from the control page (ADR 0005).
 */
export const scheduledReports = pgTable(
  "scheduled_reports",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    cadence: reportCadence().notNull(),
    scopeKind: reportScopeKind().notNull(),
    regionId: integer().references(() => regions.id),
    storeId: integer().references(() => stores.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "scheduled_reports_scope",
      sql`((${t.scopeKind} = 'region') = (${t.regionId} is not null)) and ((${t.scopeKind} = 'store') = (${t.storeId} is not null))`,
    ),
  ],
);

/** Who receives a Scheduled Report: existing users whose Location Scope covers it. */
export const scheduledReportRecipients = pgTable(
  "scheduled_report_recipients",
  {
    scheduledReportId: integer()
      .notNull()
      .references(() => scheduledReports.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.scheduledReportId, t.userId] })],
);

/** `sending` claims a period while it is being sent, so a repeated run cannot send it twice. */
export const reportDeliveryStatus = pgEnum("report_delivery_status", ["sending", "sent", "failed"]);

/**
 * Glossary: Report Delivery. One per Scheduled Report and period a run
 * handles: sent, or failed after 4 attempts. A period already sent (or being
 * sent) is never sent again; a failed one is tried again by the next run.
 * Kept when its Scheduled Report is deleted, under the name it had.
 */
export const reportDeliveries = pgTable(
  "report_deliveries",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    scheduledReportId: integer().references(() => scheduledReports.id, { onDelete: "set null" }),
    reportName: text().notNull(),
    periodFrom: date().notNull(),
    periodTo: date().notNull(),
    referenceTime: timestamp({ withTimezone: true }).notNull(),
    status: reportDeliveryStatus().notNull(),
    attempts: integer().notNull().default(0),
    recipientCount: integer().notNull().default(0),
    failureReason: text(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex("report_deliveries_one_per_period_idx")
      .on(t.scheduledReportId, t.periodFrom, t.periodTo)
      .where(sql`${t.status} <> 'failed'`),
    index("report_deliveries_reference_time_idx").on(t.referenceTime),
  ],
);

/**
 * The Sales Drop check is evaluated at most once per Store per Business Day
 * (spec #1, user story 49): the first evaluation from 10:00 WIB claims the day.
 */
export const salesDropEvaluations = pgTable(
  "sales_drop_evaluations",
  {
    storeId: integer()
      .notNull()
      .references(() => stores.id),
    businessDay: date().notNull(),
    evaluatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.storeId, t.businessDay] })],
);
