import { useEffect, useRef, useState } from 'react';
import { ADMIN_PATH } from '../../services/adminAuth';
import { useConfirm } from './confirm';

/**
 * Router ของหน้าแอดมิน — ทุกหน้าจอมี URL ของตัวเอง ปุ่มย้อนกลับของเบราว์เซอร์จึงย้อนภายในแอดมินได้
 *   #/<path>/tours            รายการทัวร์ (ค่าเริ่มต้น)
 *   #/<path>/tours/new        เพิ่มทัวร์
 *   #/<path>/tours/<id>       แก้ไขทัวร์
 *   #/<path>/articles[...]    แบบเดียวกันสำหรับบทความ
 */
export type AdminTab = 'tours' | 'articles';
export interface AdminRoute {
  tab: AdminTab;
  /** null = หน้ารายการ / 'new' = เพิ่มใหม่ / อื่น ๆ = id ที่กำลังแก้ */
  id: string | null;
}

const prefix = () => `#/${ADMIN_PATH ?? 'admin'}`;

export const adminHref = (tab: AdminTab, id?: string | null): string =>
  `${prefix()}/${tab}${id ? `/${encodeURIComponent(id)}` : ''}`;

function parse(): AdminRoute {
  const rest = window.location.hash.slice(prefix().length).split('/').filter(Boolean);
  return { tab: rest[0] === 'articles' ? 'articles' : 'tours', id: rest[1] ? decodeURIComponent(rest[1]) : null };
}

/** แจ้งทุกตัวที่ฟัง hashchange (รวม App) หลังเปลี่ยน URL ด้วย pushState/replaceState */
const notify = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

/** ลำดับของรายการในประวัติ (เก็บใน history.state) — ใช้รู้ว่าผู้ใช้กดย้อนกลับหรือไปข้างหน้า */
interface AdminState {
  adminIdx?: number;
  adminFromList?: boolean;
}
const stateIdx = (): number => (history.state as AdminState | null)?.adminIdx ?? -1;

/* ---------- ป้องกันออกจากฟอร์มที่ยังไม่บันทึก ---------- */

interface Guard {
  isDirty: () => boolean;
  /** ถามผู้ใช้ — true = ทิ้งการแก้ไขได้ */
  confirmLeave: () => Promise<boolean>;
}
let guard: Guard | null = null;
/** ข้ามการถามครั้งถัดไป (ใช้ตอนบันทึก/ยกเลิกที่ยืนยันแล้ว) */
let skipGuard = false;

/**
 * ฟอร์มเรียกใช้เพื่อกันการออกโดยไม่ตั้งใจ (ปุ่มย้อนกลับ, เปลี่ยนแท็บ, ปิด/รีเฟรชหน้า)
 * changes() คืนรายการช่องที่แก้ไขแต่ยังไม่บันทึก
 */
export function useLeaveGuard(changes: () => string[]): void {
  const confirm = useConfirm();
  const ref = useRef(changes);
  ref.current = changes;

  useEffect(() => {
    const g: Guard = {
      isDirty: () => ref.current().length > 0,
      confirmLeave: () => {
        const list = ref.current();
        return confirm({
          title: 'ทิ้งการแก้ไข?',
          message: `มี ${list.length} ช่องที่แก้ไขแต่ยังไม่ได้บันทึก`,
          details: list,
          confirmLabel: 'ทิ้งการแก้ไข',
          cancelLabel: 'กลับไปแก้ต่อ',
          danger: true,
        });
      },
    };
    guard = g;
    // ปิดแท็บ/รีเฟรช: เบราว์เซอร์แสดงกล่องเตือนของมันเอง
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!g.isDirty()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      if (guard === g) guard = null;
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [confirm]);
}

/* ---------- เปลี่ยนหน้า ---------- */

interface NavOptions {
  /** แทนที่หน้าปัจจุบันในประวัติ (ไม่เพิ่มรายการให้กดย้อนกลับ) */
  replace?: boolean;
  /** ไม่ต้องถามเรื่องการแก้ไขที่ยังไม่บันทึก (ผู้ใช้ยืนยันแล้ว) */
  force?: boolean;
}

/** เปิดหน้าในแอดมิน — เปิดฟอร์มจากหน้ารายการจะจำไว้ เพื่อให้ปิดฟอร์มแล้วกลับที่เดิมในประวัติ */
export async function adminNavigate(tab: AdminTab, id: string | null = null, opts: NavOptions = {}): Promise<void> {
  const url = adminHref(tab, id);
  if (url === window.location.hash) return;
  // กดปุ่มในแอดมินขณะมีการแก้ไขค้าง → ถามก่อนเปลี่ยน URL (ประวัติจะได้ไม่มีรายการค้าง)
  if (!opts.force && guard?.isDirty()) {
    if (!(await guard.confirmLeave())) return;
    guard = null;
  }
  skipGuard = true;
  const fromList = parse().id === null && id !== null;
  if (opts.replace) history.replaceState(history.state, '', url);
  else history.pushState({ adminFromList: fromList, adminIdx: stateIdx() + 1 } satisfies AdminState, '', url);
  notify();
}

/** ปิดฟอร์มกลับไปหน้ารายการ — ถ้าเปิดมาจากหน้ารายการ ใช้ history.back() ประวัติจะไม่ซ้ำ */
export function closeAdminForm(tab: AdminTab): void {
  skipGuard = true;
  if ((history.state as AdminState | null)?.adminFromList) history.back();
  else adminNavigate(tab, null, { replace: true, force: true });
}

/** หน้าปัจจุบันของแอดมินจาก URL (อัปเดตเมื่อกดย้อนกลับ/ไปข้างหน้า) */
export function useAdminLocation(): AdminRoute {
  const [route, setRoute] = useState<AdminRoute>(parse);
  const current = useRef(window.location.hash);
  /** history.state ของหน้าปัจจุบัน (ใช้คืนกลับเมื่อผู้ใช้เลือกแก้ต่อ) */
  const currentState = useRef<AdminState | null>(null);

  useEffect(() => {
    // เข้า #/<path> เฉย ๆ → ใช้ #/<path>/tours (แทนที่ ไม่เพิ่มประวัติ)
    const url = window.location.hash === prefix() || window.location.hash === `${prefix()}/` ? adminHref('tours') : window.location.hash;
    if (stateIdx() < 0) history.replaceState({ ...(history.state as object | null), adminIdx: 0 }, '', url);
    else if (url !== window.location.hash) history.replaceState(history.state, '', url);
    current.current = window.location.hash;
    currentState.current = history.state as AdminState | null;

    let asking = false;

    /**
     * ปุ่มย้อนกลับ/ไปข้างหน้าของเบราว์เซอร์ (และการพิมพ์ URL ใหม่) — ตรวจการแก้ไขค้างที่ popstate
     * เพราะ popstate เกิดก่อน hashchange: ถ้ารอ hashchange, App จะสลับไปหน้าเว็บและถอดหน้าแอดมินออกก่อนเราได้ถาม
     */
    const onPop = async () => {
      const target = window.location.hash;
      if (target === current.current || asking || skipGuard || !guard?.isDirty()) return;
      // พากลับมาที่ฟอร์มทันที (hashchange ที่ตามมาจะเห็น URL ฟอร์มเหมือนเดิม) แล้วค่อยถาม
      const wentBack = stateIdx() < (currentState.current?.adminIdx ?? 0);
      asking = true;
      history.pushState(currentState.current, '', current.current);
      const ok = await guard.confirmLeave();
      asking = false;
      if (!ok) return;
      skipGuard = true;
      guard = null;
      // ย้อนกลับ: ถอยจากรายการที่เพิ่งคืนไป (ประวัติจะไม่มีฟอร์มค้าง) / ไปข้างหน้า: เปิดหน้าปลายทาง
      if (wentBack) history.back();
      else window.location.hash = target || '#';
    };

    /** อัปเดตหน้าตาม URL */
    const onHash = () => {
      const target = window.location.hash;
      if (target === current.current || asking) return;
      skipGuard = false;
      current.current = target;
      currentState.current = history.state as AdminState | null;
      setRoute(parse());
    };

    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  return route;
}

/* ---------- ลิงก์ไปหน้าเว็บ (หน้าบ้าน) ---------- */

/** URL เต็มของหน้าเว็บ เช่น https://napaii.com/#/tours/jp1 (ใช้กับลิงก์ "ดูบนเว็บ" ที่เปิดในแท็บใหม่) */
export const publicUrl = (hash = ''): string => `${window.location.origin}${window.location.pathname}${hash || '#'}`;
