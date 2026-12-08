import type { Localized } from '../types';
import { TOUR_PHOTOS } from './photos';

/**
 * ป๊อปอัปโฆษณาที่เด้งตอนเปิดเว็บครั้งแรก
 * - ความถี่ตาม frequency (ค่าเริ่มต้น: วันละครั้ง)
 * - เปลี่ยน id เมื่อเปลี่ยนแคมเปญ หรือมีทัวร์ลดแรงกว่าเดิม → เด้งใหม่ทันที
 * - enabled: false = ปิดป๊อปอัป
 * - % ส่วนลดในหัวข้อคำนวณจากทัวร์ที่ลดราคาจริงอัตโนมัติ ({n} = ส่วนลดสูงสุด)
 */
export const PROMO_POPUP = {
  enabled: true,
  id: 'welcome-2026-12',
  /**
   * ความถี่ที่เด้ง
   * 'daily'   = วันละครั้ง (เวลาไทย)
   * 'session' = ทุกครั้งที่เปิดเว็บใหม่ (ปิดแท็บแล้วเปิดใหม่)
   * 'once'    = ครั้งเดียวต่อแคมเปญ
   * 'always'  = ทุกครั้งที่โหลดหน้า (ไม่แนะนำ)
   */
  frequency: 'daily' as 'daily' | 'session' | 'once' | 'always',
  /** จำนวนการ์ดทัวร์ลดราคาในป๊อปอัป (เรียงจากลดมากสุด) */
  maxDeals: 3,
  /** แสดงหลังเปิดเว็บกี่มิลลิวินาที (หลังหน้า loading หาย) */
  delayMs: 900,
  image: TOUR_PHOTOS.jp1?.large ?? TOUR_PHOTOS.jp1?.src ?? '',
  eyebrow: { en: 'Year-end deals', th: 'โปรส่งท้ายปี' } as Localized,
  title: { en: 'Overseas tours up to {n}% off', th: 'ทัวร์ต่างประเทศ ลดสูงสุด {n}%' } as Localized,
  text: {
    en: 'Japan, Korea, Vietnam, China and more — with Thai-speaking guides.',
    th: 'ญี่ปุ่น เกาหลี เวียดนาม จีน และอีกมากมาย พร้อมไกด์พูดไทยดูแลตลอดทริป',
  } as Localized,
  cta: { en: 'See all deals', th: 'ดูทัวร์ลดราคาทั้งหมด' } as Localized,
  /** ลิงก์ของปุ่ม (ส่วนในหน้าเว็บ หรือหน้าทัวร์ เช่น #/tours/jp1) */
  href: '#featured',
};
