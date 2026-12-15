# Sentosa Mart Store Monitoring

Monitoring for Sentosa Mart's BI team and store managers: sales, stock and member data read from every store's own system, shown by location, with alerts and reports. All amounts are in Rupiah; there is one country (Indonesia) and no city or merchant level.

## Locations

**Region**:
A named group of stores; the middle level of the hierarchy country > region > store.
_Alias_: wilayah
_Avoid_: area, zone, city

**Store**:
A Sentosa Mart outlet with its own store system. Belongs to exactly one region, which can no longer change once the store has data; stores do not move between regions.
_Alias_: toko
_Avoid_: outlet, branch, merchant

**Not Connected Store**:
A store that has been added but whose store system has never been pulled successfully.
_Alias_: toko belum terhubung

**Deactivated Store**:
A store that has closed. It is no longer monitored, but its history stays in reports.
_Avoid_: deleted store

**Store System**:
A store's own system that holds its sales, stock and member data. Monitoring only reads from it, never writes.
_Alias_: sistem toko
_Avoid_: POS, store API

**Location Scope**:
The stores a user is allowed to see: all stores, one region, or one store.
_Alias_: cakupan lokasi

**Business Day**:
A calendar day in WIB. "Today", "same weekday" and every day-based window use it, whatever timezone the store is in.

## Sales

**Net Sales**:
The Rupiah amount sold after discounts, returns and voids, including PPN, as the store system reports it.
_Alias_: penjualan
_Avoid_: revenue, omzet, gross sales

**Member Sale**:
A sale where a member card was used, at any store.
_Avoid_: member transaction

**Member Share**:
Member sales as a fraction of net sales, for a store, a region or the whole country.
_Alias_: porsi penjualan member

**Sales Drop**:
A store's net sales so far today are at least 20% below the average of the last 4 same weekdays up to the same time of day.
_Alias_: penurunan penjualan

## Stock

**Batch**:
A quantity of one product at one store that shares a single expiry date.

**Carried Product**:
A product that has had stock above zero at a store at least once.

**Out of Stock**:
A carried product whose total quantity across all its batches is zero. A product the store has never carried is not out of stock.

**Stockout**:
One period during which a product is out of stock at a store, from the first time it is seen at zero until the first time it is seen above zero. Counted in the month it starts.
_Alias_: kejadian stockout
_Avoid_: empty stock, stock-out event

**Expiring Soon**:
A batch whose expiry date falls within the next 7 days.
_Alias_: kedaluwarsa dalam 7 hari

## Members

**Member**:
A person holding a Sentosa Mart member card. One card number identifies one member at every store.
_Avoid_: customer, cardholder, loyalty user

**Home Store**:
The store where a member registered. Per-store member counts use it.

**Last Activity**:
The later of a member's last purchase and their join date.

**New Member**:
A member who joined in the last 30 days. Counted separately from active and inactive.
_Alias_: member baru

**Active Member**:
A member whose last activity is within the last 60 days.
_Alias_: member aktif

**Inactive Member**:
A member whose last activity is more than 60 days ago.
_Alias_: member tidak aktif
_Avoid_: churned member, dormant member

## Data Freshness

**Pull**:
One read of a store's sales, stock or member data from its **Store System**, started by hand for a chosen **Reference Time**.
_Alias_: penarikan data
_Avoid_: sync, import, push

**Late Store**:
A store whose oldest last successful pull, across sales, stock and members, was more than 2 hours before the **Reference Time**. A quiet store with no new transactions is not late.
_Alias_: toko telat, data telat
_Avoid_: stale store, offline store

**Reference Time**:
The moment that a pull, a late-store check or a scheduled report run treats as "now". Defaults to the current time.
_Alias_: waktu acuan
_Avoid_: simulated time, clock

**Late Period**:
One period during which a store is late, from when it becomes late until its next successful pull.
_Alias_: periode telat

## Roles

**Admin**:
Manages users, their roles and location scopes, and adds stores. Sees all stores.

**BI Lead**:
Sees all stores, manages scheduled reports and receives late-store alerts.

**BI Analyst**:
Sees all stores, uses dashboards, reports and exports.

**Regional Manager**:
Sees exactly one region and receives stockout and sales-drop alerts for its stores.

**Store Manager**:
Sees exactly one store.

## Reports and Alerts

**Report**:
A PDF summary of a location scope over a date range.
_Alias_: laporan

**Scheduled Report**:
A report set up to be emailed to chosen users for every day, week or month. Each run is started by hand.
_Alias_: laporan terjadwal

**Report Delivery**:
One attempt to email a scheduled report; it is either sent or failed.

**Alert**:
An email about a stockout, a sales drop or a late store. Only one is sent per occurrence until the condition recovers.
_Avoid_: notification, warning
