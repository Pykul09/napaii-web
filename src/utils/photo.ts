import type { TourPhoto } from '../types';

/** เครดิตรูปแบบสั้น "© ผู้ถ่าย · สัญญาอนุญาต" — undefined ถ้าไม่ได้ใส่ผู้ถ่าย (เช่น รูปของบริษัทเอง) */
export function photoCredit(p: TourPhoto | undefined): string | undefined {
  if (!p?.author.trim()) return undefined;
  return [`© ${p.author.trim()}`, p.license.trim()].filter(Boolean).join(' · ');
}

/** เครดิตแบบเต็มสำหรับท้ายบทความ/PDF เช่น "Photo: X · CC BY 4.0 (Wikimedia Commons)" */
export function photoCreditLine(p: TourPhoto | undefined): string | undefined {
  if (!p?.author.trim()) return undefined;
  const source = /wikimedia\.org/.test(p.page) ? ' (Wikimedia Commons)' : '';
  return `Photo: ${[p.author.trim(), p.license.trim()].filter(Boolean).join(' · ')}${source}`;
}
