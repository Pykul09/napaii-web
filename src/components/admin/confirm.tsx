import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

/** ตัวเลือกของกล่องยืนยัน */
export interface ConfirmOptions {
  title: string;
  message?: string;
  /** รายการรายละเอียด เช่น ช่องที่เปลี่ยน */
  details?: string[];
  /** ข้อความเตือนเพิ่ม (แสดงเป็นสีแดง) */
  warnings?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  /** การกระทำที่ย้อนกลับไม่ได้ (ลบ/ทิ้งการแก้ไข) — ปุ่มยืนยันเป็นสีแดง และโฟกัสที่ปุ่มยกเลิกก่อน */
  danger?: boolean;
}

type Confirm = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

/** เรียกกล่องยืนยัน: `if (!(await confirm({...}))) return;` */
export function useConfirm(): Confirm {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside <ConfirmProvider>');
  return ctx;
}

const MAX_DETAILS = 12;

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ opts: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  const confirm = useCallback<Confirm>(
    (opts) =>
      new Promise<boolean>((resolve) => {
        setState({ opts, resolve });
      }),
    [],
  );

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!state || !dlg) return;
    if (!dlg.open) dlg.showModal();
    (state.opts.danger ? cancelRef : okRef).current?.focus();
  }, [state]);

  const close = (ok: boolean) => {
    dialogRef.current?.close();
    state?.resolve(ok);
    setState(null);
  };

  const opts = state?.opts;
  const details = opts?.details ?? [];

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <dialog
        ref={dialogRef}
        className="adm-dlg"
        aria-labelledby="adm-dlg-title"
        // Esc = ยกเลิก
        onCancel={(e) => {
          e.preventDefault();
          close(false);
        }}
        // คลิกพื้นหลังนอกกล่อง = ยกเลิก
        onMouseDown={(e) => e.target === e.currentTarget && close(false)}
      >
        {opts && (
          <div className="adm-dlg-body">
            <h3 id="adm-dlg-title">{opts.title}</h3>
            {opts.message && <p>{opts.message}</p>}
            {details.length > 0 && (
              <ul className="adm-dlg-list">
                {details.slice(0, MAX_DETAILS).map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
                {details.length > MAX_DETAILS && <li className="adm-mut">และอีก {details.length - MAX_DETAILS} รายการ</li>}
              </ul>
            )}
            {opts.warnings?.map((w, i) => (
              <p key={i} className="adm-err">⚠ {w}</p>
            ))}
            <div className="adm-dlg-act">
              <button type="button" ref={cancelRef} onClick={() => close(false)}>
                {opts.cancelLabel ?? 'ยกเลิก'}
              </button>
              <button type="button" ref={okRef} className={opts.danger ? 'danger' : 'pri'} onClick={() => close(true)}>
                {opts.confirmLabel}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmContext.Provider>
  );
}

/* ---------- เทียบข้อมูลก่อน/หลังแก้ ---------- */

/** ค่าว่าง (undefined, '', [], false) ถือว่าเท่ากัน และไม่สนช่องว่างหัวท้ายข้อความ (ฟอร์มตัดให้ตอนบันทึกอยู่แล้ว) */
const norm = (v: unknown): string => {
  if (v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0)) return 'null';
  return JSON.stringify(v, (_k, x: unknown) => (typeof x === 'string' ? x.trim() : x));
};

/** แสดงค่าแบบสั้นในรายการเปลี่ยนแปลง (เฉพาะค่าธรรมดา) */
const short = (v: unknown): string | null => {
  if (v === undefined || v === null || v === '') return '(ว่าง)';
  if (typeof v === 'number') return v.toLocaleString('th-TH');
  if (typeof v === 'boolean') return v ? 'ใช่' : 'ไม่';
  if (typeof v === 'string') return v.length > 40 ? `${v.slice(0, 40)}…` : v;
  return null;
};

/**
 * รายการช่องที่เปลี่ยน เช่น "ราคาต่อท่าน: 59,900 → 55,900" / "โปรแกรมรายวัน (แก้ไข)"
 * labels กำหนดชื่อภาษาไทยของแต่ละช่อง และใช้เป็นลำดับการแสดง — ช่องที่ไม่มีใน labels จะไม่ถูกนับ
 */
export function diffFields<T extends object>(before: T, after: T, labels: Partial<Record<keyof T, string>>, values?: Partial<Record<keyof T, (v: unknown) => string>>): string[] {
  const out: string[] = [];
  (Object.keys(labels) as (keyof T)[]).forEach((k) => {
    const a = before[k];
    const b = after[k];
    if (norm(a) === norm(b)) return;
    const fmt = values?.[k];
    const sa = fmt ? fmt(a) : short(a);
    const sb = fmt ? fmt(b) : short(b);
    out.push(sa !== null && sb !== null ? `${labels[k]}: ${sa} → ${sb}` : `${labels[k]} (แก้ไข)`);
  });
  return out;
}
