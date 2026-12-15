type Place = { id: number; name: string; regionId: number; regionName: string }

/**
 * What a table covers, for the export dialog: the chosen Store or Region, or
 * the user's own scope ("Semua lokasi", one Region, one Store).
 */
export function placeLabel(live: Place[], filter: { regionId?: number; storeId?: number } = {}): string {
  if (filter.storeId !== undefined) return live.find((s) => s.id === filter.storeId)?.name ?? "Toko"
  if (filter.regionId !== undefined) return live.find((s) => s.regionId === filter.regionId)?.regionName ?? "Wilayah"
  if (live.length === 1) return live[0].name
  const regions = new Set(live.map((s) => s.regionId))
  return regions.size === 1 ? live[0].regionName : "Semua lokasi"
}
