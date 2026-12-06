import { ARTICLES, SOON_TOURS, TOURS } from '../data/tours';
import type { Article, TourItem } from '../types';
import { storage } from './storage';

/**
 * ที่เก็บข้อมูลหลังบ้าน (ทัวร์ + บทความ) สำหรับระบบแอดมิน #/admin
 *
 * เวอร์ชันสาธิต: เก็บใน localStorage ของเบราว์เซอร์ (ครั้งแรกคัดลอกจาก src/data/tours.ts)
 * แก้ในหน้าแอดมินแล้วหน้าเว็บในเบราว์เซอร์เดียวกันจะเห็นทันที แต่ผู้ใช้คนอื่นจะไม่เห็น
 *
 * เมื่อมี backend จริง: เขียน class ใหม่ที่ implements AdminStore โดยเรียก REST API เช่น
 *   GET    /tours            list
 *   POST   /tours            create
 *   PUT    /tours/:id        update
 *   DELETE /tours/:id        remove
 * (บทความใช้รูปแบบเดียวกันที่ /articles) แล้วสลับ export `adminStore` ด้านล่าง
 * ทุก endpoint ที่เขียนข้อมูลต้องตรวจสิทธิ์แอดมินฝั่งเซิร์ฟเวอร์เสมอ
 */
export interface Collection<T extends { id: string }> {
  list(): T[];
  get(id: string): T | undefined;
  /** เพิ่มใหม่ — throw ถ้า id ซ้ำ */
  create(item: T): T;
  /** แก้ไขรายการเดิม (เปลี่ยน id ได้ ถ้า id ใหม่ไม่ซ้ำ) */
  update(id: string, item: T): T;
  remove(id: string): void;
}

export interface AdminStore {
  tours: Collection<TourItem>;
  articles: Collection<Article>;
  /** ล้างการแก้ไขทั้งหมด กลับไปใช้ข้อมูลตัวอย่างจาก src/data/tours.ts */
  reset(): void;
}

export class DuplicateIdError extends Error {
  constructor(public readonly id: string) {
    super(`ID "${id}" already exists`);
    this.name = 'DuplicateIdError';
  }
}

const TOURS_KEY = 'napaii_admin_tours';
const ARTICLES_KEY = 'napaii_admin_articles';

function localCollection<T extends { id: string }>(key: string, seed: () => T[]): Collection<T> {
  const read = (): T[] => storage.get<T[] | null>(key, null) ?? seed();
  const write = (items: T[]) => storage.set(key, items);
  return {
    list: read,
    get: (id) => read().find((x) => x.id === id),
    create(item) {
      const items = read();
      if (items.some((x) => x.id === item.id)) throw new DuplicateIdError(item.id);
      write([item, ...items]);
      return item;
    },
    update(id, item) {
      const items = read();
      if (item.id !== id && items.some((x) => x.id === item.id)) throw new DuplicateIdError(item.id);
      write(items.map((x) => (x.id === id ? item : x)));
      return item;
    },
    remove(id) {
      write(read().filter((x) => x.id !== id));
    },
  };
}

export const adminStore: AdminStore = {
  tours: localCollection<TourItem>(TOURS_KEY, () => [...TOURS, ...SOON_TOURS]),
  articles: localCollection<Article>(ARTICLES_KEY, () => ARTICLES),
  reset() {
    try {
      localStorage.removeItem(TOURS_KEY);
      localStorage.removeItem(ARTICLES_KEY);
    } catch {
      // ใช้ localStorage ไม่ได้ — ไม่มีอะไรให้ล้าง
    }
  },
};

/**
 * ทัวร์ที่แสดงบนหน้าเว็บได้: ไม่ใช่ draft และมีวันเดินทางอย่างน้อย 1 รอบ
 * (การ์ด/หน้ารายละเอียดต้องมีวันที่ — ทัวร์ไม่มีวันเดินทางจะทำให้หน้าเว็บพัง จึงไม่แสดง)
 */
export const publicTours = (): TourItem[] =>
  adminStore.tours.list().filter((t) => t.status !== 'draft' && t.departures.length > 0);
/** ทัวร์ที่เปิดขาย (status ไม่ใส่ หรือ 'onsale') */
export const onSaleTours = (): TourItem[] => publicTours().filter((t) => !t.status || t.status === 'onsale');
/** ทัวร์ที่กำลังจะเปิดขาย */
export const soonTours = (): TourItem[] => publicTours().filter((t) => t.status === 'soon');
