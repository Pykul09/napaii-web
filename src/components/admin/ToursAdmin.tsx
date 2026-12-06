import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { COUNTRIES, findCountry } from '../../data/tours';
import { adminStore, DuplicateIdError, publicTours } from '../../services/admin';
import { tourHref } from '../../hooks/useTourRoute';
import type { CategoryKey, CountryCode, ItineraryDay, TourItem, TourPhoto, TourStatus } from '../../types';
import { discountPct, isSoldOut, nextDeparture, todayBangkok } from '../../utils/calendar';
import { diffFields, useConfirm } from './confirm';
import { adminNavigate, closeAdminForm, publicUrl, useLeaveGuard } from './router';
import { CATEGORIES, cleanPhoto, CoverField, Field, GalleryField, L, LocField, numOrUndef, pairsToText, textToList, textToPairs } from './fields';

/** ป้ายสถานะของทัวร์ (คำนวณจากข้อมูลเหมือนหน้าเว็บ) */
type Badge = 'onsale' | 'soon' | 'draft' | 'soldout' | 'promo' | 'hot' | 'nodate';

function badgesOf(t: TourItem): { key: Badge; label: string }[] {
  const out: { key: Badge; label: string }[] = [];
  const status = t.status ?? 'onsale';
  out.push({ key: status, label: status === 'soon' ? 'เร็ว ๆ นี้' : status === 'draft' ? 'ซ่อน' : 'เปิดขาย' });
  if (status === 'draft') return out;
  if (isSoldOut(t)) out.push({ key: 'soldout', label: 'เต็ม' });
  const pct = discountPct(t);
  if (pct > 0) out.push({ key: 'promo', label: `ลด ${pct}%` });
  if (t.hot && !isSoldOut(t)) out.push({ key: 'hot', label: 'HOT 🔥' });
  if (t.departures.length === 0) out.push({ key: 'nodate', label: 'ไม่มีวันเดินทาง — ไม่แสดงบนเว็บ' });
  else if (!nextDeparture(t)) out.push({ key: 'nodate', label: 'ไม่มีรอบเดินทาง' });
  return out;
}

const FILTERS: { key: Badge | 'all'; label: string }[] = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'onsale', label: 'เปิดขาย' },
  { key: 'soon', label: 'เร็ว ๆ นี้' },
  { key: 'draft', label: 'ซ่อน' },
  { key: 'soldout', label: 'เต็ม' },
  { key: 'promo', label: 'ลดราคา' },
  { key: 'hot', label: 'HOT' },
  { key: 'nodate', label: 'ไม่มีรอบเดินทาง' },
];

const blankTour = (): TourItem => ({
  id: '',
  status: 'onsale',
  code: '',
  title: L(),
  country: 'jp',
  cities: [],
  route: L(),
  category: 'culture',
  days: 5,
  departures: [],
  price: 0,
  seatsLeft: 30,
  booked: 0,
  attendees: [],
  keywords: '',
  variant: 0,
  description: L(),
  highlights: [],
  itinerary: [],
});

const itineraryToText = (items: ItineraryDay[]): string => items.map((d) => `${d.day} | ${d.text.en} | ${d.text.th}`).join('\n');
const textToItinerary = (text: string): ItineraryDay[] =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [day = '', en = '', th = ''] = line.split('|').map((s) => s.trim());
      return { day, text: L(en, th || en) };
    });

const fmt = (n: number) => n.toLocaleString('th-TH');

const STATUS_LABEL: Record<TourStatus, string> = { onsale: 'เปิดขาย', soon: 'เร็ว ๆ นี้', draft: 'ซ่อน' };

/** ชื่อช่องสำหรับสรุปการเปลี่ยนแปลงในกล่องยืนยัน (เรียงตามฟอร์ม) */
const TOUR_LABELS: Partial<Record<keyof TourItem, string>> = {
  id: 'ID', code: 'รหัสทัวร์', status: 'สถานะ', country: 'ประเทศ', category: 'หมวด', days: 'จำนวนวัน', hot: 'HOT', variant: 'ลายโปสเตอร์',
  title: 'ชื่อทัวร์', route: 'เส้นทาง', description: 'รายละเอียด', cities: 'เมือง', keywords: 'คำค้น',
  cover: 'รูปหน้าปก', gallery: 'รูปเพิ่มเติม',
  price: 'ราคาต่อท่าน', originalPrice: 'ราคาก่อนลด', promoEnds: 'โปรถึงวันที่', seatsLeft: 'ที่นั่งว่าง', booked: 'จองแล้ว', attendees: 'อวาตาร์ผู้จอง', departures: 'วันเดินทาง',
  highlights: 'ไฮไลต์', itinerary: 'โปรแกรมรายวัน',
};
const TOUR_VALUES: Partial<Record<keyof TourItem, (v: unknown) => string>> = {
  status: (v) => STATUS_LABEL[(v as TourStatus | undefined) ?? 'onsale'],
  title: (v) => (v as TourItem['title']).th || (v as TourItem['title']).en || '(ว่าง)',
  departures: (v) => {
    const d = (v as string[] | undefined) ?? [];
    return d.length ? d.slice(0, 3).join(', ') + (d.length > 3 ? ` +${d.length - 3}` : '') : '(ไม่มี)';
  },
  gallery: (v) => `${(v as unknown[] | undefined)?.length ?? 0} รูป`,
};

/** รหัสทัวร์ในตาราง — ลิงก์เปิดหน้าทัวร์บนเว็บในแท็บใหม่ (เฉพาะทัวร์ที่หน้าเว็บแสดงอยู่) */
function TourCodeLink({ tour, visible }: { tour: TourItem; visible: boolean }) {
  if (!visible) {
    return (
      <span title={tour.status === 'draft' ? 'ทัวร์ซ่อนอยู่ ไม่แสดงบนเว็บ' : 'ไม่มีวันเดินทาง ไม่แสดงบนเว็บ'}>{tour.code}</span>
    );
  }
  return (
    <a href={publicUrl(tourHref(tour.id))} target="_blank" rel="noopener noreferrer" title="เปิดหน้าทัวร์บนเว็บ (แท็บใหม่)">
      {tour.code} ↗
    </a>
  );
}

export function ToursAdmin({ editId }: { editId: string | null }) {
  const [items, setItems] = useState<TourItem[]>(() => adminStore.tours.list());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Badge | 'all'>('all');

  const refresh = () => setItems(adminStore.tours.list());

  const q = query.trim().toLowerCase();
  const shown = items
    .filter((t) => !q || [t.id, t.code, t.title.en, t.title.th, t.country].some((s) => s.toLowerCase().includes(q)))
    .filter((t) => filter === 'all' || badgesOf(t).some((b) => b.key === filter));
  // ทัวร์ที่หน้าเว็บแสดงจริง (ไม่ซ่อน และมีวันเดินทาง) — ทัวร์อื่นไม่มีลิงก์ เพราะเปิดไปจะเจอ "ไม่พบทัวร์"
  const visibleIds = new Set(publicTours().map((x) => x.id));
  const count = (key: Badge | 'all') => (key === 'all' ? items.length : items.filter((t) => badgesOf(t).some((b) => b.key === key)).length);

  const confirm = useConfirm();
  const onDelete = async (t: TourItem) => {
    const usedBy = adminStore.articles.list().filter((a) => a.tourId === t.id);
    const ok = await confirm({
      title: `ลบทัวร์ ${t.code}?`,
      message: `"${t.title.th || t.title.en}" จะถูกลบถาวร ย้อนกลับไม่ได้ ถ้าแค่ไม่อยากให้ลูกค้าเห็น ใช้สถานะ "ซ่อน" แทน`,
      details: [`สถานะ: ${badgesOf(t).map((b) => b.label).join(', ')}`, `รอบเดินทาง ${t.departures.length} รอบ · จองแล้ว ${t.booked} คน`],
      warnings: usedBy.length ? [`มีบทความ ${usedBy.length} เรื่องลิงก์มาที่ทัวร์นี้ จะไม่มีปุ่มไปทัวร์อีก`] : undefined,
      confirmLabel: 'ลบทัวร์',
      danger: true,
    });
    if (!ok) return;
    adminStore.tours.remove(t.id);
    refresh();
  };

  // จำตำแหน่งเลื่อนของหน้ารายการ: เปิดฟอร์ม → ขึ้นบนสุด / ปิดฟอร์ม → กลับที่เดิม
  const listScroll = useRef(0);
  const wasEditing = useRef(editId !== null);
  useLayoutEffect(() => {
    if (editId !== null && !wasEditing.current) window.scrollTo(0, 0);
    if (editId === null && wasEditing.current) window.scrollTo(0, listScroll.current);
    wasEditing.current = editId !== null;
  }, [editId]);
  const open = (id: string) => {
    listScroll.current = window.scrollY;
    adminNavigate('tours', id);
  };

  if (editId !== null) {
    const isNew = editId === 'new';
    const found = isNew ? undefined : adminStore.tours.get(editId);
    if (!isNew && !found) {
      return (
        <section>
          <p className="adm-err">ไม่พบทัวร์ ID "{editId}" (อาจถูกลบหรือเปลี่ยน ID แล้ว)</p>
          <button type="button" onClick={() => adminNavigate('tours', null, { replace: true })}>กลับไปหน้ารายการ</button>
        </section>
      );
    }
    return (
      <TourForm
        key={editId}
        initial={isNew ? blankTour() : structuredClone(found!)}
        isNew={isNew}
        onCancel={() => closeAdminForm('tours')}
        onSave={(tour) => {
          if (isNew) adminStore.tours.create(tour);
          else adminStore.tours.update(editId, tour);
          refresh();
          closeAdminForm('tours');
        }}
      />
    );
  }

  return (
    <section>
      <div className="adm-bar">
        <h2>ทัวร์ ({items.length})</h2>
        <input type="search" placeholder="ค้นหา รหัส / ชื่อ / ประเทศ" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className="pri" onClick={() => open('new')}>
          + เพิ่มทัวร์
        </button>
      </div>
      <div className="adm-filters" role="group" aria-label="กรองตามสถานะ">
        {FILTERS.map((f) => (
          <button type="button" key={f.key} className={filter === f.key ? 'on' : ''} onClick={() => setFilter(f.key)}>
            {f.label} ({count(f.key)})
          </button>
        ))}
      </div>
      <table className="adm-t">
        <thead>
          <tr>
            <th />
            <th>รหัส</th>
            <th>ชื่อทัวร์</th>
            <th>ประเทศ</th>
            <th>สถานะ</th>
            <th>วัน</th>
            <th className="r">ราคา</th>
            <th className="r">ที่ว่าง</th>
            <th>รอบถัดไป</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {shown.map((t) => (
            <tr key={t.id}>
              <td>{t.cover ? <img className="adm-mini" src={t.cover.src} alt="" loading="lazy" /> : <div className="adm-mini-ph" />}</td>
              <td>
                <TourCodeLink tour={t} visible={visibleIds.has(t.id)} />
                <div className="adm-mut">{t.id}</div>
              </td>
              <td>
                {t.title.th}
                <div className="adm-mut">{t.title.en}</div>
              </td>
              <td>{findCountry(t.country).flag} {t.country.toUpperCase()}</td>
              <td>
                <div className="adm-badges">
                  {badgesOf(t).map((b) => (
                    <span key={b.key} className={`adm-b ${b.key}`}>{b.label}</span>
                  ))}
                </div>
              </td>
              <td>{t.days}</td>
              <td className="r">{fmt(t.price)}</td>
              <td className="r">{t.seatsLeft}</td>
              <td>{t.departures[0] ?? '-'}</td>
              <td className="adm-act">
                <button type="button" onClick={() => open(t.id)}>แก้ไข</button>
                <button type="button" className="del" onClick={() => onDelete(t)}>ลบ</button>
              </td>
            </tr>
          ))}
          {shown.length === 0 && (
            <tr>
              <td colSpan={10} className="adm-mut">ไม่พบทัวร์</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

function TourForm({
  initial,
  isNew,
  onSave,
  onCancel,
}: {
  initial: TourItem;
  isNew: boolean;
  onSave: (t: TourItem) => void;
  onCancel: () => void;
}) {
  const [t, setT] = useState<TourItem>(initial);
  const set = <K extends keyof TourItem>(k: K, v: TourItem[K]) => setT((x) => ({ ...x, [k]: v }));
  // ช่องที่เป็นรายการ เก็บเป็นข้อความระหว่างแก้ แล้วแปลงตอนบันทึก
  const [departures, setDepartures] = useState(initial.departures.join('\n'));
  const [cities, setCities] = useState((initial.cities ?? []).join(', '));
  const [attendees, setAttendees] = useState(initial.attendees.join(', '));
  const [highlights, setHighlights] = useState(pairsToText(initial.highlights));
  const [itinerary, setItinerary] = useState(itineraryToText(initial.itinerary));
  const [originalPrice, setOriginalPrice] = useState(initial.originalPrice?.toString() ?? '');
  const [gallery, setGallery] = useState<TourPhoto[]>(initial.gallery ?? []);
  const [error, setError] = useState('');

  const confirm = useConfirm();

  /** รวมค่าจากฟอร์มเป็นทัวร์ (ยังไม่ตรวจความถูกต้อง) — ใช้ทั้งตอนบันทึกและตอนเช็กว่ามีการแก้ไขไหม */
  const build = (): TourItem => {
    const op = numOrUndef(originalPrice);
    const tour: TourItem = {
      ...t,
      code: t.code.toUpperCase(),
      departures: textToList(departures).sort(),
      cities: textToList(cities),
      attendees: textToList(attendees),
      highlights: textToPairs(highlights),
      itinerary: textToItinerary(itinerary),
      originalPrice: op && op > t.price ? op : undefined,
      promoEnds: op && op > t.price ? t.promoEnds || undefined : undefined,
      cover: cleanPhoto(t.cover),
      gallery: gallery.map(cleanPhoto).filter((p): p is TourPhoto => !!p),
    };
    if (!tour.gallery?.length) delete tour.gallery;
    if (!tour.cover) delete tour.cover;
    return tour;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const tour = build();
    const deps = tour.departures;
    const bad = deps.find((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d));
    if (bad) return setError(`วันเดินทาง "${bad}" ต้องเป็นรูปแบบ YYYY-MM-DD`);
    if (!/^[\w-]+$/.test(tour.id)) return setError('ID ใช้ได้เฉพาะ a-z 0-9 _ -');
    const status = tour.status ?? 'onsale';
    if (status !== 'draft' && deps.length === 0) {
      return setError('ทัวร์ที่เปิดขายหรือ "เร็ว ๆ นี้" ต้องมีวันเดินทางอย่างน้อย 1 รอบ (หรือเปลี่ยนสถานะเป็น "ซ่อน")');
    }

    const warnings: string[] = [];
    if (status !== 'draft' && !deps.some((d) => d >= todayBangkok())) {
      warnings.push(status === 'soon' ? 'วันเดินทางทุกรอบผ่านไปแล้ว — ทัวร์นี้จะไม่ขึ้นในส่วน "เปิดจองเร็ว ๆ นี้"' : 'วันเดินทางทุกรอบผ่านไปแล้ว — ลูกค้าจะจองไม่ได้');
    }
    if (!isNew && tour.id !== initial.id) warnings.push(`เปลี่ยน ID จาก "${initial.id}" — ลิงก์เดิมที่เคยแชร์จะใช้ไม่ได้`);

    const changes = isNew ? [] : diffFields(initial, tour, TOUR_LABELS, TOUR_VALUES);
    if (!isNew && changes.length === 0) return setError('ยังไม่มีการแก้ไข');
    const ok = await confirm({
      title: isNew ? `เพิ่มทัวร์ ${tour.code}?` : `บันทึกการแก้ไขทัวร์ ${initial.code}?`,
      message: isNew ? `"${tour.title.th || tour.title.en}" จะ${status === 'draft' ? 'ถูกเก็บไว้แบบซ่อน' : 'แสดงบนหน้าเว็บทันที'}` : `แก้ไข ${changes.length} ช่อง — มีผลบนหน้าเว็บทันที`,
      details: isNew
        ? [`สถานะ: ${STATUS_LABEL[status]}`, `ราคา ${fmt(tour.price)} บาท · ${tour.days} วัน`, `รอบเดินทาง ${deps.length} รอบ · ที่นั่งว่าง ${tour.seatsLeft}`]
        : changes,
      warnings,
      confirmLabel: isNew ? 'เพิ่มทัวร์' : 'บันทึก',
    });
    if (!ok) return;
    try {
      onSave(tour);
    } catch (err) {
      setError(err instanceof DuplicateIdError ? `ID "${err.id}" มีอยู่แล้ว` : String(err));
    }
  };

  // กดย้อนกลับ / เปลี่ยนแท็บ / ปิดหน้า ขณะมีการแก้ไขค้าง → ถามก่อน
  useLeaveGuard(() => diffFields(initial, build(), TOUR_LABELS, TOUR_VALUES));

  /** ยกเลิก — ถ้ามีการแก้ไขที่ยังไม่บันทึก ถามก่อนทิ้ง */
  const cancel = async () => {
    const changes = diffFields(initial, build(), TOUR_LABELS, TOUR_VALUES);
    if (changes.length > 0) {
      const ok = await confirm({
        title: 'ทิ้งการแก้ไข?',
        message: `มี ${changes.length} ช่องที่แก้ไขแต่ยังไม่ได้บันทึก`,
        details: changes,
        confirmLabel: 'ทิ้งการแก้ไข',
        cancelLabel: 'กลับไปแก้ต่อ',
        danger: true,
      });
      if (!ok) return;
    }
    onCancel();
  };

  return (
    <form className="adm-form" onSubmit={submit}>
      <div className="adm-bar">
        <h2>{isNew ? 'เพิ่มทัวร์' : `แก้ไขทัวร์ ${initial.code}`}</h2>
        {!isNew && publicTours().some((x) => x.id === initial.id) && (
          <a href={publicUrl(tourHref(initial.id))} target="_blank" rel="noopener noreferrer">ดูบนเว็บ ↗</a>
        )}
        <span className="adm-sp" />
        <button type="button" onClick={cancel}>ยกเลิก</button>
        <button type="submit" className="pri">บันทึก</button>
      </div>
      {error && <p className="adm-err">{error}</p>}

      <fieldset>
        <legend>ข้อมูลหลัก</legend>
        <Field label="ID (ใช้ใน URL)" hint="เช่น jp4">
          <input required value={t.id} onChange={(e) => set('id', e.target.value.trim())} />
        </Field>
        <Field label="รหัสทัวร์" hint="เช่น JP004">
          <input required value={t.code} onChange={(e) => set('code', e.target.value)} />
        </Field>
        <Field label="สถานะ">
          <select value={t.status ?? 'onsale'} onChange={(e) => set('status', e.target.value as TourStatus)}>
            <option value="onsale">เปิดขาย</option>
            <option value="soon">เร็ว ๆ นี้ (ยังไม่เปิดจอง)</option>
            <option value="draft">ซ่อน (ไม่แสดงบนหน้าเว็บ)</option>
          </select>
        </Field>
        <Field label="ประเทศ">
          <select value={t.country} onChange={(e) => set('country', e.target.value as CountryCode)}>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.flag} {c.name.th}</option>
            ))}
          </select>
        </Field>
        <Field label="หมวด">
          <select value={t.category} onChange={(e) => set('category', e.target.value as CategoryKey)}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="จำนวนวัน">
          <input type="number" min={1} required value={t.days} onChange={(e) => set('days', Number(e.target.value))} />
        </Field>
        <Field label="ทัวร์ขายดี (HOT)">
          <input type="checkbox" checked={!!t.hot} onChange={(e) => set('hot', e.target.checked || undefined)} />
        </Field>
        <Field label="ลายโปสเตอร์ (0-4)">
          <input type="number" min={0} max={4} value={t.variant} onChange={(e) => set('variant', Number(e.target.value))} />
        </Field>
        <LocField label="ชื่อทัวร์" required value={t.title} onChange={(v) => set('title', v)} />
        <LocField label="เส้นทาง" value={t.route} onChange={(v) => set('route', v)} />
        <LocField label="รายละเอียด" multiline value={t.description} onChange={(v) => set('description', v)} />
        <Field label="เมือง (key ใน CITIES)" hint="คั่นด้วย , เช่น tokyo, kyoto" wide>
          <input value={cities} onChange={(e) => setCities(e.target.value)} />
        </Field>
        <Field label="คำค้นเพิ่มเติม" wide>
          <input value={t.keywords} onChange={(e) => set('keywords', e.target.value)} />
        </Field>
      </fieldset>

      <fieldset>
        <legend>รูปภาพ</legend>
        <CoverField label="รูปหน้าปก (การ์ดทัวร์ + รูปแรกของหน้ารายละเอียด)" value={t.cover} onChange={(p) => set('cover', p)} />
        <GalleryField
          label="รูปเพิ่มเติม (สไลด์ในหน้ารายละเอียด)"
          hint="สูงสุด 3 รูป ต่อจากรูปหน้าปก — ไม่ใส่รูปเลยจะใช้ลายโปสเตอร์แทน"
          value={gallery}
          onChange={setGallery}
          max={3}
        />
      </fieldset>

      <fieldset>
        <legend>ราคาและที่นั่ง</legend>
        <Field label="ราคาต่อท่าน (บาท)">
          <input type="number" min={0} required value={t.price} onChange={(e) => set('price', Number(e.target.value))} />
        </Field>
        <Field label="ราคาก่อนลด" hint="สูงกว่าราคาขาย = ขึ้นป้ายลดราคาอัตโนมัติ / ว่าง = ไม่มีโปร">
          <input type="number" min={0} value={originalPrice} onChange={(e) => setOriginalPrice(e.target.value)} />
        </Field>
        <Field label="โปรถึงวันที่" hint="เลยวันนี้ป้ายลดราคาจะหายเอง">
          <input type="date" value={t.promoEnds ?? ''} onChange={(e) => set('promoEnds', e.target.value)} />
        </Field>
        <Field label="ที่นั่งว่าง" hint="0 = ขึ้นป้าย เต็ม อัตโนมัติ">
          <input type="number" min={0} required value={t.seatsLeft} onChange={(e) => set('seatsLeft', Number(e.target.value))} />
        </Field>
        <Field label="จองแล้ว (คน)">
          <input type="number" min={0} value={t.booked} onChange={(e) => set('booked', Number(e.target.value))} />
        </Field>
        <Field label="อวาตาร์ผู้จอง" hint="เช่น AM, PK, +12">
          <input value={attendees} onChange={(e) => setAttendees(e.target.value)} />
        </Field>
        <Field label="วันเดินทาง" hint="บรรทัดละวัน YYYY-MM-DD" wide>
          <textarea rows={4} value={departures} onChange={(e) => setDepartures(e.target.value)} />
        </Field>
      </fieldset>

      <fieldset>
        <legend>ไฮไลต์และโปรแกรม</legend>
        <Field label="ไฮไลต์" hint="บรรทัดละรายการ: EN | TH" wide>
          <textarea rows={4} value={highlights} onChange={(e) => setHighlights(e.target.value)} />
        </Field>
        <Field label="โปรแกรมรายวัน" hint="บรรทัดละวัน: วัน | EN | TH (วันใส่เป็นช่วงได้ เช่น 4-5)" wide>
          <textarea rows={8} value={itinerary} onChange={(e) => setItinerary(e.target.value)} />
        </Field>
      </fieldset>
    </form>
  );
}
