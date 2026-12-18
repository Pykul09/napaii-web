import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { COUNTRIES, findCountry } from '../data/tours';
import { useI18n, type MessageKey } from '../i18n';
import type { CountryCode } from '../types';
import { LineIcon } from './LineIcon';
import type { TripRequest } from './BookingDrawer';

/** ช่วงงบประมาณต่อคน (บาท) — '' = ไม่ระบุ */
const BUDGETS: { key: string; label: MessageKey }[] = [
  { key: '', label: 'trip.budget.any' },
  { key: 'lt20', label: 'trip.budget.lt20' },
  { key: '20-40', label: 'trip.budget.20_40' },
  { key: '40-70', label: 'trip.budget.40_70' },
  { key: 'gt70', label: 'trip.budget.gt70' },
];

interface Props {
  request: TripRequest;
  /** message = ข้อความเต็ม (คัดลอก/ส่งบนมือถือ), short = ฉบับย่อสำหรับ QR บนคอมพิวเตอร์ */
  onSubmit: (message: string, short: string) => void;
}

/** ตัวนับ − / + (เช่น จำนวนผู้ใหญ่ เด็ก จำนวนวัน) */
function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (update: (n: number) => number) => void }) {
  return (
    <div className="tr-step">
      <span>{label}</span>
      <div role="group" aria-label={label}>
        <button type="button" aria-label="−" onClick={() => onChange((n) => Math.max(min, n - 1))} disabled={value <= min}>
          −
        </button>
        <b aria-live="polite">{value}</b>
        <button type="button" aria-label="+" onClick={() => onChange((n) => Math.min(max, n + 1))} disabled={value >= max}>
          +
        </button>
      </div>
    </div>
  );
}

/**
 * ฟอร์มกรองความต้องการคร่าว ๆ สำหรับ "ขอทริปส่วนตัว / ทริปกลุ่ม"
 * กดส่งแล้วสร้างข้อความสรุปส่งเข้า LINE ให้แอดมินใช้จัดทริปและเสนอราคา
 */
export function TripRequestForm({ request, onSubmit }: Props) {
  const { t, loc, monthYear } = useI18n();
  const { user } = useAuth();
  const group = request === 'group';

  // ตัวเลือกเดือนเดินทาง: เดือนนี้ + 12 เดือนถัดไป
  const months = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 13 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
  }, []);

  const [country, setCountry] = useState<CountryCode | 'other' | ''>('');
  const [places, setPlaces] = useState('');
  const [month, setMonth] = useState('');
  const [days, setDays] = useState(5);
  const [adults, setAdults] = useState(group ? 10 : 2);
  const [children, setChildren] = useState(0);
  const [budget, setBudget] = useState('');
  const [groupName, setGroupName] = useState('');
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.profile?.phone ?? '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  // ล็อกอิน/แก้โปรไฟล์หลังเปิดเว็บ (ฟอร์มสร้างไว้ตั้งแต่โหลดหน้า) → เติมชื่อ/เบอร์ใหม่
  // แทนเฉพาะช่องที่ว่างหรือยังเป็นค่าที่ระบบเติมไว้ ไม่ทับสิ่งที่ลูกค้าพิมพ์เอง
  const auto = useRef({ name: name, phone: phone });
  useEffect(() => {
    if (!user) return;
    const prev = auto.current;
    const next = { name: user.name, phone: user.profile?.phone ?? '' };
    setName((v) => (!v || v === prev.name ? next.name : v));
    setPhone((v) => (!v || v === prev.phone ? next.phone : v));
    auto.current = next;
  }, [user]);

  const countryName = country === 'other' ? t('trip.otherCountry') : country ? loc(findCountry(country).name) : '';
  const monthName = month ? monthYear(`${month}-01`) : t('trip.flexible');
  const budgetName = t(BUDGETS.find((b) => b.key === budget)?.label ?? 'trip.budget.any');
  const total = adults + children;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!country) {
      setError(t('trip.err.country'));
      return;
    }
    setError('');
    const head = t(group ? 'trip.msgGroup' : 'trip.msgPrivate');
    const message = [
      head,
      `🌏 ${t('trip.country')}: ${countryName}`,
      places.trim() && `📍 ${t('trip.places')}: ${places.trim()}`,
      `📅 ${t('trip.when')}: ${monthName} · ${t('trip.daysN', { n: days })}`,
      `👥 ${t('trip.people', { a: adults, c: children, n: total })}`,
      `💰 ${t('trip.budget')}: ${budgetName}`,
      group && groupName.trim() && `🏢 ${t('trip.groupName')}: ${groupName.trim()}`,
      (name.trim() || phone.trim()) && `🙋 ${t('trip.contact')}: ${[name.trim(), phone.trim()].filter(Boolean).join(' · ')}`,
      note.trim() && `📝 ${t('trip.note')}: ${note.trim()}`,
    ]
      .filter(Boolean)
      .join('\n');
    // ฉบับย่อสำหรับ QR (ไม่มีอีโมจิ/หมายเหตุ เพื่อให้ QR ไม่แน่นจนสแกนยาก)
    const short = `${head}: ${countryName}, ${monthName}, ${t('trip.daysN', { n: days })}, ${t('trip.people', { a: adults, c: children, n: total })}${budget ? `, ${budgetName}` : ''}`;
    onSubmit(message, short);
  };

  return (
    <form className="tr" onSubmit={submit} noValidate>
      <label className="tr-field">
        <span>🌏 {t('trip.country')} *</span>
        <select value={country} onChange={(e) => setCountry(e.target.value as CountryCode | 'other' | '')} aria-invalid={!!error}>
          <option value="">{t('trip.pickCountry')}</option>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.flag} {loc(c.name)}
            </option>
          ))}
          <option value="other">{t('trip.otherCountry')}</option>
        </select>
        {error && <small className="tr-err">{error}</small>}
      </label>

      <label className="tr-field">
        <span>📍 {t('trip.places')}</span>
        <input value={places} onChange={(e) => setPlaces(e.target.value)} placeholder={t('trip.placesHint')} />
      </label>

      <div className="tr-row">
        <label className="tr-field">
          <span>📅 {t('trip.when')}</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">{t('trip.flexible')}</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthYear(`${m}-01`)}
              </option>
            ))}
          </select>
        </label>
        <Stepper label={t('trip.days')} value={days} min={1} max={30} onChange={setDays} />
      </div>

      <div className="tr-row">
        <Stepper label={t('trip.adults')} value={adults} min={1} max={200} onChange={setAdults} />
        <Stepper label={t('trip.children')} value={children} min={0} max={100} onChange={setChildren} />
      </div>
      <p className="tr-total">👥 {t('trip.totalN', { n: total })}</p>

      <label className="tr-field">
        <span>💰 {t('trip.budget')}</span>
        <select value={budget} onChange={(e) => setBudget(e.target.value)}>
          {BUDGETS.map((b) => (
            <option key={b.key} value={b.key}>
              {t(b.label)}
            </option>
          ))}
        </select>
      </label>

      {group && (
        <label className="tr-field">
          <span>🏢 {t('trip.groupName')}</span>
          <input value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder={t('trip.groupHint')} />
        </label>
      )}

      <div className="tr-row">
        <label className="tr-field">
          <span>🙋 {t('trip.name')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="tr-field">
          <span>📞 {t('trip.phone')}</span>
          <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
        </label>
      </div>

      <label className="tr-field">
        <span>📝 {t('trip.note')}</span>
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('trip.noteHint')} />
      </label>

      <button type="submit" className="bk-opt bk-line tr-send">
        <span className="bk-ic">
          <LineIcon />
        </span>
        <span className="bk-txt">
          <b>{t('trip.send')}</b>
          <small>{t('trip.sendSub')}</small>
        </span>
        <span aria-hidden="true">›</span>
      </button>
    </form>
  );
}
