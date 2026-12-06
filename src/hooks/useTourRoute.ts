import { useEffect, useState } from 'react';
import { ADMIN_PATH } from '../services/adminAuth';

/**
 * Router แบบ hash เบา ๆ ไม่ต้องติดตั้งไลบรารีเพิ่ม (ใช้ได้กับ GitHub Pages ทันที)
 *   #/tours/jp1  → หน้ารายละเอียดทัวร์ jp1
 *   อย่างอื่น     → หน้าแรก (รวมถึง #featured, #coming-soon ที่ใช้เลื่อนในหน้าแรก)
 * ถ้าอยากได้ URL สวย /tours/jp1 ให้เปลี่ยนไปใช้ react-router-dom ภายหลัง — แก้ที่จุดนี้กับ App.tsx
 */
const TOUR_HASH = /^#\/tours\/([\w-]+)(?:\/(\d{4}-\d{2}-\d{2}))?\/?$/;

/** ลิงก์หน้าทัวร์ — ใส่ date (YYYY-MM-DD) เพื่อเลือกรอบเดินทางนั้นไว้ให้เลย เช่น #/tours/jp1/2026-12-18 */
export const tourHref = (id: string, date?: string): string => (date ? `#/tours/${id}/${date}` : `#/tours/${id}`);

/** รอบเดินทางที่ระบุใน URL ปัจจุบัน (ถ้ามี) */
export const tourRouteDate = (): string | null => TOUR_HASH.exec(window.location.hash)?.[2] ?? null;

/** เปลี่ยนรอบใน URL โดยไม่โหลดหน้าใหม่ (ลิงก์ที่คัดลอก/แชร์จะได้รอบที่เลือก) */
export function replaceTourDate(id: string, date: string): void {
  const next = tourHref(id, date);
  if (window.location.hash !== next) history.replaceState(history.state, '', next);
}

const readId = (): string | null => TOUR_HASH.exec(window.location.hash)?.[1] ?? null;

/** คืนค่า id ของทัวร์ที่กำลังเปิดอยู่ หรือ null เมื่ออยู่หน้าแรก */
export function useTourRoute(): string | null {
  const [id, setId] = useState<string | null>(readId);
  useEffect(() => {
    const onChange = () => setId(readId());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return id;
}

let homeScrollY = 0;

/** จำตำแหน่งเลื่อนของหน้าแรกก่อนเข้าหน้าทัวร์ เพื่อกลับมาที่เดิม */
export function rememberHomeScroll(): void {
  if (!TOUR_HASH.test(window.location.hash)) homeScrollY = window.scrollY;
}
export const recalledHomeScroll = (): number => homeScrollY;

/** หน้าโปรไฟล์ #/profile */
export const PROFILE_HASH = '#/profile';
const readProfile = (): boolean => window.location.hash === PROFILE_HASH;

/** true เมื่ออยู่หน้าโปรไฟล์ */
export function useProfileRoute(): boolean {
  const [on, setOn] = useState<boolean>(readProfile);
  useEffect(() => {
    const onChange = () => setOn(readProfile());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return on;
}

/**
 * หน้าแอดมิน — path ลับจาก VITE_ADMIN_PATH (ดู src/services/adminAuth.ts)
 * ไม่มีลิงก์ไปหน้านี้จากที่ใดในเว็บ ต้องพิมพ์ URL เอง เช่น https://napaii.com/#/<path>
 * path อื่น (รวม #/admin เมื่อเปลี่ยน path แล้ว) จะเป็นหน้าแรกตามปกติ ไม่บอกว่ามีหน้าแอดมิน
 */
const readAdmin = (): boolean => {
  if (!ADMIN_PATH) return false;
  const h = window.location.hash;
  return h === `#/${ADMIN_PATH}` || h.startsWith(`#/${ADMIN_PATH}/`);
};

/** true เมื่ออยู่หน้าแอดมิน */
export function useAdminRoute(): boolean {
  const [on, setOn] = useState<boolean>(readAdmin);
  useEffect(() => {
    const onChange = () => setOn(readAdmin());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  // ไม่ให้ search engine เก็บหน้าแอดมิน
  useEffect(() => {
    if (!on) return;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    const prevTitle = document.title;
    document.title = 'Admin';
    return () => {
      meta.remove();
      document.title = prevTitle;
    };
  }, [on]);
  return on;
}
