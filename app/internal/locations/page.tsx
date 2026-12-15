// Temporary internal page (ticket #3): proves DB -> service layer -> page end to end.
// Replaced by the Regions and Stores admin screen in a later ticket.
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { db } from "@/lib/db";
import { STUB_ALL_STORES_USER } from "@/lib/monitoring/context";
import { listRegionsWithStores, type StoreStatus } from "@/lib/monitoring/locations";

export const metadata: Metadata = { title: "Wilayah dan toko (internal)" };

const STATUS_LABEL: Record<StoreStatus, string> = {
  not_connected: "Toko baru",
  connected: "Terhubung",
  deactivated: "Nonaktif",
};

async function RegionList() {
  await connection();
  const regions = await listRegionsWithStores({ db }, STUB_ALL_STORES_USER);

  if (regions.length === 0) {
    return <p className="text-muted-foreground">Belum ada wilayah. Jalankan seeder.</p>;
  }

  return (
    <div className="space-y-6">
      {regions.map((region) => (
        <section key={region.id} className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 font-medium">{region.name}</h2>
          <ul className="divide-y">
            {region.stores.map((store) => (
              <li key={store.id} className="flex items-center justify-between py-2 text-sm">
                <span>
                  <span className="mr-2 font-mono text-muted-foreground">{store.code}</span>
                  {store.name}
                </span>
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs" data-status={store.status}>
                  {STATUS_LABEL[store.status]}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function InternalLocationsPage() {
  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-6 text-xl font-semibold">Wilayah dan toko</h1>
      <Suspense fallback={<p className="text-muted-foreground">Memuat…</p>}>
        <RegionList />
      </Suspense>
    </main>
  );
}
