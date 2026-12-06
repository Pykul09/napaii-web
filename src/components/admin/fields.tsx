import { useState, type ReactNode } from 'react';
import type { CategoryKey, Localized, TourPhoto } from '../../types';

export const CATEGORIES: CategoryKey[] = ['culture', 'nature', 'food', 'beach', 'city', 'adventure', 'guide', 'tips'];

export const L = (en = '', th = ''): Localized => ({ en, th });

/** แปลงรายการสองภาษาเป็นข้อความบรรทัดละรายการ "EN | TH" */
export const pairsToText = (items: Localized[] = []): string => items.map((x) => `${x.en} | ${x.th}`).join('\n');
export const textToPairs = (text: string): Localized[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [en = '', th = ''] = line.split('|').map((s) => s.trim());
      return L(en, th || en);
    });

/** รายการคั่นด้วย , หรือขึ้นบรรทัดใหม่ */
export const textToList = (text: string): string[] =>
  text
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

export const numOrUndef = (s: string): number | undefined => (s.trim() === '' ? undefined : Number(s));

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`adm-f${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** ช่องกรอกข้อความสองภาษา (EN / TH) */
export function LocField({
  label,
  value,
  onChange,
  multiline,
  required,
}: {
  label: string;
  value: Localized;
  onChange: (v: Localized) => void;
  multiline?: boolean;
  required?: boolean;
}) {
  const Input = multiline ? 'textarea' : 'input';
  return (
    <div className="adm-f wide">
      <span>{label}</span>
      <div className="adm-loc">
        <Input placeholder="EN" required={required} value={value.en} onChange={(e) => onChange({ ...value, en: e.target.value })} />
        <Input placeholder="TH" required={required} value={value.th} onChange={(e) => onChange({ ...value, th: e.target.value })} />
      </div>
    </div>
  );
}

const blankPhoto = (): TourPhoto => ({ src: '', author: '', license: '', page: '' });

/** ตัดรูปที่ไม่ได้ใส่ URL ออก และตัดช่องว่างหัวท้าย */
export function cleanPhoto(p: TourPhoto | undefined): TourPhoto | undefined {
  const src = p?.src.trim();
  if (!p || !src) return undefined;
  const large = p.large?.trim();
  return { src, ...(large ? { large } : {}), author: p.author.trim(), license: p.license.trim(), page: p.page.trim() };
}

/** แก้รูป 1 รูป: URL + เครดิต พร้อมภาพตัวอย่าง */
function PhotoRow({ value, onChange, onRemove }: { value: TourPhoto; onChange: (p: TourPhoto) => void; onRemove?: () => void }) {
  const [broken, setBroken] = useState(false);
  const set = (k: keyof TourPhoto, v: string) => {
    if (k === 'src') setBroken(false);
    onChange({ ...value, [k]: v });
  };
  return (
    <div className="adm-photo">
      <div className="adm-thumb">
        {value.src.trim() && !broken ? (
          <img src={value.src} alt="" onError={() => setBroken(true)} />
        ) : (
          <span>{broken ? 'โหลดรูปไม่ได้' : 'ไม่มีรูป'}</span>
        )}
      </div>
      <div className="adm-photo-f">
        <input type="url" placeholder="URL รูป (https://...)" value={value.src} onChange={(e) => set('src', e.target.value)} />
        <input type="url" placeholder="URL รูปใหญ่สำหรับเต็มจอ (ไม่บังคับ)" value={value.large ?? ''} onChange={(e) => set('large', e.target.value)} />
        <div className="adm-loc">
          <input placeholder="ผู้ถ่าย (ว่าง = รูปของบริษัท ไม่แสดงเครดิต)" value={value.author} onChange={(e) => set('author', e.target.value)} />
          <input placeholder="สัญญาอนุญาต เช่น CC BY 4.0" value={value.license} onChange={(e) => set('license', e.target.value)} />
        </div>
        <input type="url" placeholder="หน้าต้นฉบับของรูป (ไม่บังคับ)" value={value.page} onChange={(e) => set('page', e.target.value)} />
      </div>
      {onRemove && (
        <button type="button" className="del" onClick={onRemove}>ลบรูป</button>
      )}
    </div>
  );
}

/** รูปหน้าปก 1 รูป */
export function CoverField({ label, value, onChange }: { label: string; value?: TourPhoto; onChange: (p: TourPhoto) => void }) {
  return (
    <div className="adm-f wide">
      <span>{label}</span>
      <PhotoRow value={value ?? blankPhoto()} onChange={onChange} />
    </div>
  );
}

/** รายการรูปเพิ่มเติม (เพิ่ม/ลบ/เลื่อนลำดับ) */
export function GalleryField({ label, hint, value, onChange, max }: { label: string; hint?: string; value: TourPhoto[]; onChange: (v: TourPhoto[]) => void; max: number }) {
  const move = (i: number, d: number) => {
    const next = [...value];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div className="adm-f wide">
      <span>{label}</span>
      {hint && <small>{hint}</small>}
      {value.map((p, i) => (
        <div key={i} className="adm-gal-row">
          <div className="adm-gal-ord">
            <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="เลื่อนขึ้น">↑</button>
            <button type="button" disabled={i === value.length - 1} onClick={() => move(i, 1)} aria-label="เลื่อนลง">↓</button>
          </div>
          <PhotoRow
            value={p}
            onChange={(np) => onChange(value.map((x, j) => (j === i ? np : x)))}
            onRemove={() => onChange(value.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      {value.length < max && (
        <button type="button" className="adm-add" onClick={() => onChange([...value, blankPhoto()])}>+ เพิ่มรูป</button>
      )}
    </div>
  );
}
