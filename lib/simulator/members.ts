/**
 * The simulated Store Systems' Members (spec #1, user story 34): about 220
 * per Store at the end of 2026, joining a few days apart since the start of
 * 2024. Each Member is generated from the Store code and an index, so the same
 * card number always has the same name, phone and join date.
 *
 * Some Members stop shopping after a while (they become Inactive Members), a
 * few change their phone number later (a "changed" Member), and a small share
 * of Member Sales happen away from the Home Store.
 */
import { addBusinessDays, startOfBusinessDay, type BusinessDay } from "@/lib/business-day";
import type { Member } from "@/lib/store-system/contract";

import { SIMULATED_STORE_CODES } from "./constants";
import { createRandom, hashSeed, type Random } from "./random";

/** The first Member of every Store joined on this day. */
const FIRST_JOIN_DAY: BusinessDay = "2024-01-01";
/** Members are generated up to this day; later days simply have no new Members. */
const LAST_JOIN_DAY: BusinessDay = "2031-12-31";
const LAPSE_SHARE = 0.25;
const PHONE_CHANGE_SHARE = 0.06;
/** Share of a Store's Member Sales made by Members of another Store. */
export const VISITING_SHARE = 0.08;

const FIRST_NAMES = [
  "Siti", "Agus", "Made", "Rudi", "Nurul", "Dewi", "Budi", "Putu", "Rina", "Joko", "Wulan", "Hendra",
  "Ayu", "Bayu", "Fitri", "Andi", "Lestari", "Rizky", "Indah", "Eko", "Ratna", "Yusuf", "Maya", "Dimas",
  "Sari", "Teguh", "Nadia", "Fajar", "Wahyu", "Citra", "Arif", "Yuni", "Galih", "Intan", "Hadi", "Mega",
] as const;
const LAST_NAMES = [
  "Rahmawati", "Prasetyo", "Lestari", "Hartono", "Hidayah", "Santoso", "Wijaya", "Saputra", "Kurniawan",
  "Susanti", "Nugroho", "Permata", "Setiawan", "Handayani", "Gunawan", "Pratama", "Utami", "Siregar",
  "Wibowo", "Maharani", "Firmansyah", "Puspita", "Hakim", "Anggraini",
] as const;
const PHONE_PREFIXES = ["0812", "0813", "0821", "0822", "0838", "0852", "0857", "0877", "0878", "0896"] as const;

/** A Member as the simulator holds it, with the facts that drive its sales. */
export type SimulatedMember = {
  cardNo: string;
  name: string;
  joinDay: BusinessDay;
  joinedAt: Date;
  phone: string;
  /** A later phone number and when it changed, for some Members. */
  phoneChange: { at: Date; phone: string } | null;
  /** The last Business Day the Member shops, for Members who stop. */
  lastShoppingDay: BusinessDay | null;
};

/** Card numbers: `88`, four digits from the Store code, then the Member's number at that Store. */
export function memberCardNo(storeCode: string, index: number): string {
  return `88${String(hashSeed(`card|${storeCode}`) % 10_000).padStart(4, "0")}${String(index + 1).padStart(6, "0")}`;
}

function phoneNumber(random: Random): string {
  const prefix = PHONE_PREFIXES[random.int(0, PHONE_PREFIXES.length - 1)];
  return `${prefix}${String(random.int(0, 99_999_999)).padStart(8, "0")}`;
}

function memberAt(storeCode: string, index: number, joinDay: BusinessDay): SimulatedMember {
  const random = createRandom(hashSeed(`member|${storeCode}|${index}`));
  const name = `${FIRST_NAMES[random.int(0, FIRST_NAMES.length - 1)]} ${LAST_NAMES[random.int(0, LAST_NAMES.length - 1)]}`;
  const joinedAt = new Date(startOfBusinessDay(joinDay).getTime() + random.int(8 * 3600, 21 * 3600 - 1) * 1000);
  const phone = phoneNumber(random);
  const phoneChange = random.chance(PHONE_CHANGE_SHARE)
    ? {
        at: new Date(startOfBusinessDay(addBusinessDays(joinDay, random.int(30, 900))).getTime() + 10 * 3_600_000),
        phone: phoneNumber(random),
      }
    : null;
  const lastShoppingDay = random.chance(LAPSE_SHARE) ? addBusinessDays(joinDay, random.int(10, 420)) : null;
  return { cardNo: memberCardNo(storeCode, index), name, joinDay, joinedAt, phone, phoneChange, lastShoppingDay };
}

const rosters = new Map<string, SimulatedMember[]>();

/** Every Member a Store will ever register, in join order. */
export function memberRoster(storeCode: string): SimulatedMember[] {
  let roster = rosters.get(storeCode);
  if (roster) return roster;
  const random = createRandom(hashSeed(`roster|${storeCode}`));
  // One new Member every 4.4–5.4 days: about 220 by the end of 2026.
  const interval = 4.4 + random.next();
  roster = [];
  for (let index = 0; ; index++) {
    const joinDay = addBusinessDays(FIRST_JOIN_DAY, Math.floor(index * interval + random.next() * interval));
    if (joinDay > LAST_JOIN_DAY) break;
    roster.push(memberAt(storeCode, index, joinDay));
  }
  rosters.set(storeCode, roster);
  return roster;
}

const shoppers = new Map<string, SimulatedMember[]>();

/** Members who may shop on a Business Day: joined before it and not yet stopped. */
export function shoppersOn(storeCode: string, day: BusinessDay): SimulatedMember[] {
  const key = `${storeCode}|${day}`;
  let found = shoppers.get(key);
  if (!found) {
    found = memberRoster(storeCode).filter(
      (m) => m.joinDay < day && (m.lastShoppingDay === null || day <= m.lastShoppingDay),
    );
    shoppers.set(key, found);
  }
  return found;
}

/** Another simulated Store, for a visiting Member. */
export function otherStoreCode(storeCode: string, random: Random): string | null {
  const others = SIMULATED_STORE_CODES.filter((code) => code !== storeCode);
  return others.length === 0 ? null : others[random.int(0, others.length - 1)];
}

/**
 * The Store's Members as of `asOf` that joined or changed after `since`
 * (every Member when `since` is null), with their details as of `asOf`.
 */
export function membersBetween(storeCode: string, window: { since: Date | null; asOf: Date }): Member[] {
  const asOf = window.asOf.getTime();
  const since = window.since?.getTime() ?? Number.NEGATIVE_INFINITY;
  const result: Member[] = [];
  for (const m of memberRoster(storeCode)) {
    const joined = m.joinedAt.getTime();
    if (joined > asOf) break;
    const changed = m.phoneChange && m.phoneChange.at.getTime() <= asOf ? m.phoneChange : null;
    if (joined <= since && !(changed && changed.at.getTime() > since)) continue;
    result.push({
      cardNo: m.cardNo,
      name: m.name,
      phone: changed?.phone ?? m.phone,
      joinDate: m.joinDay,
      homeStoreCode: storeCode,
    });
  }
  return result;
}
