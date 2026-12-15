# UI design: Sentosa Mart monitoring

`ui-modul-monitoring-sentosa-mart.html` is the source export of the design. Open it in a browser to see every board. The PNGs are screenshots of each board, rendered at their design width:

| File | Board |
|---|---|
| 01-ringkasan.png | Ringkasan (summary), BI Lead view. The PNG is cut off; the bottom row (Produk terlaris, Alert terbaru, Kesegaran data) is in the HTML. |
| 02-penjualan.png | Penjualan: sales, compare Regions, drill-down |
| 03-stok.png | Stok: out of stock, Expiring Soon, Stockouts per month |
| 04-member-card.png | Member card |
| 05-logo-sentosa-mart.png | Logo options. Use **option C, "Monogram S"**. |
| 06-laporan.png | Laporan: PDF builder, Scheduled Reports, delivery history |
| 07-alert.png | Alert history |
| 08-status-data-toko.png | Status data toko: data freshness per Store |
| 09-pengguna-role-dan-permission.png | Pengguna: users |
| 10-jadwal-laporan-baru.png | New Scheduled Report form |
| 11-contoh-laporan-pdf.png | PDF Report (A4) |
| 12-email-alert-dan-laporan.png | Alert and Scheduled Report emails |
| 13-ringkasan-tampilan-regional-manager.png | Ringkasan, Regional Manager view |
| 14-ringkasan-tampilan-store-manager.png | Ringkasan, Store Manager view |
| 15-akses-ditolak.png | Access denied |
| 16-state-kosong-loading-dan-error.png | Empty, loading, error and export states |
| 17-komponen-sidebar-nabita.png | Sidebar component |
| 18-komponen-topbar-nabita.png | Topbar component |

## Rule: the design governs look, the spec governs behaviour

Layout, components, tokens, copy tone and number formats come from the design. What the app does, who sees what and when things run come from spec issue #1, `GLOSSARY.md` and `docs/adr/`. Where they disagree, follow the decisions below.

### Tokens and formats (from the design)

- **Font and colour:**
  - Font: Inter, with tabular numbers.
  - Brand: `#0f5c6b`, hover `#1a7486`, subtle `#e4f1f3`. Logo accent: `#f2a900`.
  - Page background: `#f8f8f7`. Cards: `#ffffff`. Stroke: `#e5e5e5`.
  - Semantic fg / bg:
    - positive `#1b561a` / `#edfded`
    - warning `#855f00` / `#fff9eb`
    - negative `#b00909` / `#fdeded`
    - info `#0049b8` / `#ecf3fe`
- **Shape:** radii 4 / 6 / 7 (button) / 8 (card) / 12 px. Light theme only.
- **Rupiah:**
  - Short: `Rp4,82 M` (miliar), `Rp33,1 jt`, `Rp78,0 rb`.
  - Full: `Rp21.400.000`.
  - No space after `Rp`.
- **Numbers:**
  - Thousands separator `.`, decimal separator `,`.
  - Deltas: `▲ 3,1%` in green, `▼ 24,0%` in red.
  - Share change in points: `▲ 0,9 poin`.
- **Time and dates:**
  - Time: `23.45 WIB`. Durations: `2 jam 53 menit`.
  - Dates: `Sabtu, 12 Desember 2026` and `12 Des 2026`.
- **Status pill colours:**
  - Red: Stok habis, alert Aktif, Gagal, 2–3 days to expiry.
  - Amber: Data telat, Telat sejak …, Belum lengkap, 5–7 days to expiry.
  - Blue: Penjualan turun, Toko baru.
  - Green: Lengkap, Tepat waktu, Terkirim, Pulih.

### Additions from the design that we accept

- **Product categories.** Each catalog product has one category: Sembako, Minuman, Makanan ringan, Susu dan olahan, Kebutuhan rumah, Perawatan diri, Lainnya. Categories live in our seeded catalog; the Store System contract is unchanged.
- **Extra sales figures:**
  - Transaction count: distinct transaction numbers that have at least one sale line. Returns and voids are not counted as transactions.
  - Average per transaction, overall and split into Member and non-member.
  - Sales per hour, top Stores, top products, and Net Sales per Store.
- **"vs rata-rata ⟨weekday⟩" comparison** on dashboards. It uses the same baseline as Sales Drop: the 4 most recent same weekdays with no Late Period, within 8 weeks, up to the same time of day. With fewer than 4 such days, no comparison is shown.
- **Period switches** "Hari ini / 7 hari / 30 hari", and "Bulan ini / Pilih tanggal" on Penjualan, limited to the history we hold.
- **Alert history page.** It lists the Alerts sent within the viewer's Location Scope, filtered by type.
  - Status "Aktif / Pulih" applies to Stockout and Late Store Alerts. Sales Drop Alerts have no status.
  - Every role except Admin sees this page, Store Managers included, but only Regional Managers and BI Leads receive the emails.
- **Search** of the Inactive Member list by name or phone number.
- **PDF range limit.** One PDF covers at most 3 months. Longer ranges show the design's "Rentang terlalu panjang" error.
- **Report name** on Scheduled Reports.
- **Logo** option C.

### Design elements we change or drop

- **No scheduler (ADR 0005).** Drop every copy line that implies one:
  - "tiap 15 menit", "tiap 1 jam", "berikutnya 00.00", "Tarikan berikutnya", "Tarikan pertama 00.00 WIB";
  - "Terkirim paling lambat 15 menit", "Percobaan gagal 8 kali";
  - "Jam kirim", "Kiriman pertama", the on-time percentage in delivery history, and "Berikutnya" times.

  Show "Tarikan terakhir ⟨time⟩" instead. A Scheduled Report shows its next due Business Day with no time. "Percobaan gagal" in the Late Store email becomes the number of failed Pulls since the last success.
- **Scheduled Report form.** Frequency is only Harian / Mingguan / Bulanan, with no day, date or time pickers. Weekly runs on Monday and covers the previous Monday to Sunday; monthly runs on the 1st and covers the previous calendar month.
  - Recipients are picked from existing users whose Location Scope covers the Report's scope; free email addresses are not allowed.
  - Scope is all Stores, one Region or one Store.
  - Edit and delete must exist even though they are not drawn.
  - Drop "Kirim ulang" and "Lihat PDF": PDFs are not stored.
- **Exports.** Exports cover one table at a time, stream straight to the browser, and use the design's format dialog: Excel or CSV, one file. Drop the "Menyiapkan file… / File siap" job states, the multi-table .zip and the page-wide "Ekspor" on Ringkasan. Above Excel's sheet row limit, offer CSV only.
- **Users page (09).**
  - Only the Admin sees it.
  - The role decides the scope: BI Lead and BI Analyst get all Stores, a Regional Manager picks one Region, a Store Manager picks one Store.
  - Drop the per-user "Terima email alert" switches, because recipients follow the role, and drop "Lihat sebagai …" (impersonation).
  - Add: create user (name, email, role, scope), which sends the set-password email; an email column; a last-visit column.
  - "Cabut akses" disables the user rather than deleting them.
- **Access denied (15).** An out-of-scope request is answered exactly like a missing record, with a not-found page. Never name the Store or say that access is the reason. Reuse the board's layout and tone with neutral copy.
- **Regional Manager view (13).** Drop the "Nasional" Member Share row. A Regional Manager sees only their Region.
- **Members (04).**
  - New Members are counted separately from Active and Inactive (glossary).
  - Drop "Total belanja 12 bulan", since history is 90 days.
  - Inactive means Last Activity more than 60 days ago.
- **Stok (03).**
  - Drop the Juni–Agustus baseline and the "Target −20%" text. Show Stockouts per month per Region and per Store for the months we have.
  - Add a "Level stok" tab with current stock per product per Store and the last stock Pull time (user story 38).
- **Status data toko (08).** "Late" uses the glossary rule: the oldest of the last successful sales, stock and Member Pulls is more than 2 hours old. Deactivated Stores are not listed. Not Connected Stores show "Toko baru".
- **PDF (11).** Expiring Soon lists products, not just a batch count, as the spec requires.
- **Emails (12).** The sender address comes from configuration (a Resend-verified domain), never `@sentosamart.example`. The set-password and "Report Delivery failed" emails are not drawn; build them in the same email layout.

### Not designed: build these from the same components and patterns

- Admin home ("Beranda"): connected percentage and Regions without a Regional Manager.
- Regions and Stores admin ("Toko dan wilayah").
- A read-only product catalog list ("Katalog produk").
- The control page (Reference Time, Pull, late-store check and report-run buttons, simulator scenarios).
- Login and set-password pages.
