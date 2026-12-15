import type { ProductCategory } from "./catalog";

type Item = { name: string; sizes: string[] };

// Base items per design category. Each item × size is one product.
const ITEMS: Record<ProductCategory, Item[]> = {
  Sembako: [
    { name: "Beras Pandan Wangi", sizes: ["2 kg", "5 kg", "10 kg"] },
    { name: "Minyak Goreng Sawit", sizes: ["1 L", "2 L"] },
    { name: "Gula Pasir", sizes: ["500 g", "1 kg"] },
    { name: "Tepung Terigu", sizes: ["500 g", "1 kg"] },
    { name: "Telur Ayam", sizes: ["10 butir", "1 kg"] },
    { name: "Garam Beryodium", sizes: ["250 g", "500 g"] },
    { name: "Kecap Manis", sizes: ["135 ml", "275 ml", "520 ml"] },
    { name: "Mi Instan Goreng", sizes: ["1 bungkus", "5 bungkus"] },
    { name: "Mi Instan Kuah Soto", sizes: ["1 bungkus", "5 bungkus"] },
    { name: "Sarden Saus Tomat", sizes: ["155 g", "425 g"] },
    { name: "Saus Sambal", sizes: ["140 ml", "340 ml"] },
    { name: "Kopi Bubuk", sizes: ["165 g", "380 g"] },
    { name: "Bihun Jagung", sizes: ["175 g", "350 g"] },
    { name: "Santan Instan", sizes: ["65 ml", "200 ml"] },
    { name: "Kacang Hijau", sizes: ["250 g", "500 g"] },
  ],
  Minuman: [
    { name: "Air Mineral", sizes: ["330 ml", "600 ml", "1,5 L"] },
    { name: "Teh Botol Melati", sizes: ["350 ml", "450 ml"] },
    { name: "Minuman Isotonik", sizes: ["500 ml", "900 ml"] },
    { name: "Jus Jeruk", sizes: ["250 ml", "1 L"] },
    { name: "Kopi Susu Siap Minum", sizes: ["200 ml", "240 ml"] },
    { name: "Minuman Soda Cola", sizes: ["330 ml", "1,5 L"] },
    { name: "Teh Celup", sizes: ["25 kantong", "50 kantong"] },
    { name: "Sirup Cocopandan", sizes: ["460 ml", "620 ml"] },
    { name: "Minuman Cokelat", sizes: ["190 ml", "1 L"] },
    { name: "Air Kelapa", sizes: ["330 ml", "1 L"] },
    { name: "Minuman Jahe Instan", sizes: ["5 sachet", "10 sachet"] },
    { name: "Kopi Instan 3in1", sizes: ["10 sachet", "20 sachet"] },
    { name: "Teh Hijau Botol", sizes: ["350 ml", "500 ml"] },
    { name: "Minuman Lidah Buaya", sizes: ["320 ml", "1 L"] },
    { name: "Susu Jahe Instan", sizes: ["5 sachet", "10 sachet"] },
  ],
  "Makanan ringan": [
    { name: "Keripik Kentang Original", sizes: ["68 g", "120 g"] },
    { name: "Keripik Singkong Balado", sizes: ["60 g", "150 g"] },
    { name: "Biskuit Kelapa", sizes: ["120 g", "300 g"] },
    { name: "Wafer Cokelat", sizes: ["50 g", "140 g"] },
    { name: "Kacang Atom", sizes: ["100 g", "250 g"] },
    { name: "Cokelat Batang", sizes: ["35 g", "100 g"] },
    { name: "Permen Mint", sizes: ["1 bungkus", "1 toples"] },
    { name: "Roti Tawar", sizes: ["200 g", "400 g"] },
    { name: "Kerupuk Udang", sizes: ["200 g", "500 g"] },
    { name: "Kue Bolu Gulung", sizes: ["1 pcs", "3 pcs"] },
    { name: "Popcorn Karamel", sizes: ["60 g", "120 g"] },
    { name: "Stik Keju", sizes: ["75 g", "150 g"] },
    { name: "Biskuit Krim Vanila", sizes: ["130 g", "260 g"] },
    { name: "Kacang Mete Panggang", sizes: ["100 g", "200 g"] },
    { name: "Keripik Pisang", sizes: ["80 g", "180 g"] },
  ],
  "Susu dan olahan": [
    { name: "Susu UHT Full Cream", sizes: ["200 ml", "1 L"] },
    { name: "Susu UHT Cokelat", sizes: ["200 ml", "1 L"] },
    { name: "Susu Kental Manis", sizes: ["370 g", "545 g"] },
    { name: "Susu Bubuk Dewasa", sizes: ["400 g", "800 g"] },
    { name: "Yoghurt Stroberi", sizes: ["100 g", "500 g"] },
    { name: "Keju Cheddar", sizes: ["165 g", "330 g"] },
    { name: "Mentega", sizes: ["200 g", "500 g"] },
    { name: "Susu Kedelai", sizes: ["250 ml", "1 L"] },
    { name: "Es Krim Vanila", sizes: ["100 ml", "700 ml"] },
    { name: "Susu Pasteurisasi", sizes: ["250 ml", "950 ml"] },
    { name: "Krim Kental", sizes: ["200 ml", "1 L"] },
    { name: "Susu Formula Anak", sizes: ["400 g", "800 g"] },
    { name: "Keju Slice", sizes: ["10 lembar", "24 lembar"] },
    { name: "Yoghurt Minum Leci", sizes: ["70 ml", "200 ml"] },
  ],
  "Kebutuhan rumah": [
    { name: "Deterjen Bubuk", sizes: ["800 g", "1,8 kg"] },
    { name: "Deterjen Cair", sizes: ["750 ml", "1,6 L"] },
    { name: "Sabun Cuci Piring", sizes: ["400 ml", "780 ml"] },
    { name: "Pewangi Pakaian", sizes: ["800 ml", "1,6 L"] },
    { name: "Pembersih Lantai", sizes: ["800 ml", "1,6 L"] },
    { name: "Tisu Wajah", sizes: ["150 lembar", "250 lembar"] },
    { name: "Tisu Gulung", sizes: ["4 rol", "10 rol"] },
    { name: "Kantong Sampah", sizes: ["10 lembar", "30 lembar"] },
    { name: "Obat Nyamuk Bakar", sizes: ["5 lingkar", "10 lingkar"] },
    { name: "Pembersih Kaca", sizes: ["440 ml", "1 L"] },
    { name: "Spons Cuci", sizes: ["1 pcs", "3 pcs"] },
    { name: "Pemutih Pakaian", sizes: ["500 ml", "1 L"] },
    { name: "Pengharum Ruangan", sizes: ["225 ml", "400 ml"] },
    { name: "Kamper Lemari", sizes: ["100 g", "200 g"] },
  ],
  "Perawatan diri": [
    { name: "Sabun Mandi Batang", sizes: ["85 g", "4 x 85 g"] },
    { name: "Sabun Mandi Cair", sizes: ["250 ml", "450 ml"] },
    { name: "Sampo Antiketombe", sizes: ["170 ml", "340 ml"] },
    { name: "Pasta Gigi", sizes: ["75 g", "190 g"] },
    { name: "Sikat Gigi", sizes: ["1 pcs", "3 pcs"] },
    { name: "Deodoran Roll On", sizes: ["25 ml", "50 ml"] },
    { name: "Losion Tubuh", sizes: ["100 ml", "200 ml"] },
    { name: "Sabun Cuci Muka", sizes: ["50 g", "100 g"] },
    { name: "Minyak Kayu Putih", sizes: ["30 ml", "60 ml", "120 ml"] },
    { name: "Popok Bayi", sizes: ["M 20", "L 30"] },
    { name: "Pembalut Wanita", sizes: ["8 pcs", "16 pcs"] },
    { name: "Bedak Bayi", sizes: ["100 g", "200 g"] },
    { name: "Kondisioner Rambut", sizes: ["170 ml", "320 ml"] },
    { name: "Cotton Bud", sizes: ["100 pcs", "200 pcs"] },
  ],
  Lainnya: [
    { name: "Baterai AA", sizes: ["2 pcs", "4 pcs"] },
    { name: "Korek Api Gas", sizes: ["1 pcs", "3 pcs"] },
    { name: "Lilin Putih", sizes: ["5 pcs", "10 pcs"] },
    { name: "Plester Luka", sizes: ["10 pcs", "50 pcs"] },
    { name: "Masker Medis", sizes: ["5 pcs", "50 pcs"] },
    { name: "Pulpen Hitam", sizes: ["1 pcs", "3 pcs"] },
    { name: "Buku Tulis", sizes: ["38 lembar", "58 lembar"] },
    { name: "Makanan Kucing Kering", sizes: ["500 g", "1,2 kg"] },
    { name: "Lampu LED", sizes: ["9 W", "13 W"] },
    { name: "Payung Lipat", sizes: ["1 pcs"] },
    { name: "Sandal Jepit", sizes: ["ukuran 40", "ukuran 42"] },
    { name: "Tali Rafia", sizes: ["1 gulung", "3 gulung"] },
    { name: "Pasir Kucing", sizes: ["5 L", "10 L"] },
  ],
};

export const CATALOG_SIZE = 200;

/**
 * The demo catalog: 200 products drawn round-robin from the categories, so every
 * category is represented. Deterministic: codes and names never change between runs.
 */
export function demoCatalog(): {
  code: string;
  name: string;
  category: ProductCategory;
}[] {
  const perCategory = (Object.keys(ITEMS) as ProductCategory[]).map(
    (category) =>
      ITEMS[category].flatMap((item) =>
        item.sizes.map((size) => ({ name: `${item.name} ${size}`, category })),
      ),
  );
  const ordered: { name: string; category: ProductCategory }[] = [];
  for (let i = 0; ordered.length < CATALOG_SIZE; i++) {
    const before = ordered.length;
    for (const list of perCategory) {
      if (i < list.length && ordered.length < CATALOG_SIZE) ordered.push(list[i]);
    }
    if (ordered.length === before) {
      throw new Error(`Catalog has fewer than ${CATALOG_SIZE} products`);
    }
  }
  return ordered.map((p, i) => ({
    code: `SM${String(i + 1).padStart(5, "0")}`,
    ...p,
  }));
}
