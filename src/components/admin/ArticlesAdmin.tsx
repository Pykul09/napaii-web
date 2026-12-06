import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { adminStore, DuplicateIdError } from '../../services/admin';
import type { Article, ArticleFact, CategoryKey, Localized } from '../../types';
import { diffFields, useConfirm } from './confirm';
import { adminNavigate, closeAdminForm, useLeaveGuard } from './router';
import { CATEGORIES, cleanPhoto, CoverField, Field, L, LocField, pairsToText, textToPairs } from './fields';

/** ข้อมูลสรุป: บรรทัดละรายการ "ไอคอน | หัวข้อ EN | หัวข้อ TH | ค่า EN | ค่า TH" */
const factsToText = (facts: ArticleFact[] = []): string =>
  facts.map((f) => [f.icon, f.label.en, f.label.th, f.value.en, f.value.th].join(' | ')).join('\n');
const textToFacts = (text: string): ArticleFact[] =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [icon = '', le = '', lt = '', ve = '', vt = ''] = line.split('|').map((x) => x.trim());
      return { icon, label: L(le, lt || le), value: L(ve, vt || ve) };
    });

const nowISO = (): string => {
  // เวลาปัจจุบันโซนกรุงเทพฯ รูปแบบ 2026-11-27T10:00:00+07:00
  const d = new Date(Date.now() + 7 * 3600_000);
  return `${d.toISOString().slice(0, 19)}+07:00`;
};

const blankArticle = (): Article => ({
  id: '',
  category: 'guide',
  title: L(),
  excerpt: L(),
  author: L('Napaii Team', 'ทีมงาน Napaii'),
  readMinutes: 5,
  variant: 0,
  createdAt: nowISO(),
  body: [],
});

/** เนื้อหา: ย่อหน้าคั่นด้วยบรรทัดว่าง */
const bodyToText = (body: Localized[] = [], lang: 'en' | 'th') => body.map((p) => p[lang]).join('\n\n');
const textToBody = (en: string, th: string): Localized[] => {
  const split = (s: string) => s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const a = split(en);
  const b = split(th);
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => L(a[i] ?? b[i], b[i] ?? a[i]));
};

/** ชื่อช่องสำหรับสรุปการเปลี่ยนแปลงในกล่องยืนยัน */
const ARTICLE_LABELS: Partial<Record<keyof Article, string>> = {
  id: 'ID', category: 'หมวด', readMinutes: 'เวลาอ่าน (นาที)', createdAt: 'สร้างเมื่อ', variant: 'ลายโปสเตอร์', tourId: 'ทัวร์ที่เกี่ยวข้อง',
  title: 'หัวข้อ', excerpt: 'คำโปรย', author: 'ผู้เขียน', cover: 'รูปหน้าปก', body: 'เนื้อหา', tips: 'เคล็ดลับ', facts: 'ข้อมูลสรุป',
};
const ARTICLE_VALUES: Partial<Record<keyof Article, (v: unknown) => string>> = {
  title: (v) => (v as Localized).th || (v as Localized).en || '(ว่าง)',
};

export function ArticlesAdmin({ editId }: { editId: string | null }) {
  const [items, setItems] = useState<Article[]>(() => adminStore.articles.list());
  const refresh = () => setItems(adminStore.articles.list());

  const confirm = useConfirm();
  const onDelete = async (a: Article) => {
    const ok = await confirm({
      title: 'ลบบทความ?',
      message: `"${a.title.th || a.title.en}" จะถูกลบถาวร ย้อนกลับไม่ได้`,
      details: [`ID: ${a.id}`, `เข้าชม ${(a.views ?? 0).toLocaleString('th-TH')} ครั้ง`],
      confirmLabel: 'ลบบทความ',
      danger: true,
    });
    if (!ok) return;
    adminStore.articles.remove(a.id);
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
    adminNavigate('articles', id);
  };

  if (editId !== null) {
    const isNew = editId === 'new';
    const found = isNew ? undefined : adminStore.articles.get(editId);
    if (!isNew && !found) {
      return (
        <section>
          <p className="adm-err">ไม่พบบทความ ID "{editId}" (อาจถูกลบหรือเปลี่ยน ID แล้ว)</p>
          <button type="button" onClick={() => adminNavigate('articles', null, { replace: true })}>กลับไปหน้ารายการ</button>
        </section>
      );
    }
    return (
      <ArticleForm
        key={editId}
        initial={isNew ? blankArticle() : structuredClone(found!)}
        isNew={isNew}
        onCancel={() => closeAdminForm('articles')}
        onSave={(a) => {
          if (isNew) adminStore.articles.create(a);
          else adminStore.articles.update(editId, a);
          refresh();
          closeAdminForm('articles');
        }}
      />
    );
  }

  return (
    <section>
      <div className="adm-bar">
        <h2>บทความ ({items.length})</h2>
        <span className="adm-sp" />
        <button type="button" className="pri" onClick={() => open('new')}>
          + เพิ่มบทความ
        </button>
      </div>
      <table className="adm-t">
        <thead>
          <tr>
            <th />
            <th>ID</th>
            <th>หัวข้อ</th>
            <th>หมวด</th>
            <th>สร้างเมื่อ</th>
            <th className="r">เข้าชม</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr key={a.id}>
              <td>{a.cover ? <img className="adm-mini" src={a.cover.src} alt="" loading="lazy" /> : <div className="adm-mini-ph" />}</td>
              <td>{a.id}</td>
              <td>
                {a.title.th}
                <div className="adm-mut">{a.title.en}</div>
              </td>
              <td>{a.category}</td>
              <td>{a.createdAt?.slice(0, 10) ?? '-'}</td>
              <td className="r">{a.views ?? 0}</td>
              <td className="adm-act">
                <button type="button" onClick={() => open(a.id)}>แก้ไข</button>
                <button type="button" className="del" onClick={() => onDelete(a)}>ลบ</button>
              </td>
            </tr>
          ))}
          {items.length === 0 && (
            <tr>
              <td colSpan={7} className="adm-mut">ยังไม่มีบทความ</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

function ArticleForm({
  initial,
  isNew,
  onSave,
  onCancel,
}: {
  initial: Article;
  isNew: boolean;
  onSave: (a: Article) => void;
  onCancel: () => void;
}) {
  const [a, setA] = useState<Article>(initial);
  const set = <K extends keyof Article>(k: K, v: Article[K]) => setA((x) => ({ ...x, [k]: v }));
  const [bodyEn, setBodyEn] = useState(bodyToText(initial.body, 'en'));
  const [bodyTh, setBodyTh] = useState(bodyToText(initial.body, 'th'));
  const [tips, setTips] = useState(pairsToText(initial.tips));
  const [facts, setFacts] = useState(factsToText(initial.facts));
  const [error, setError] = useState('');
  const tours = adminStore.tours.list();

  const confirm = useConfirm();

  /** รวมค่าจากฟอร์มเป็นบทความ (ยังไม่ตรวจความถูกต้อง) */
  const build = (): Article => {
    const tipList = textToPairs(tips);
    const factList = textToFacts(facts);
    const article: Article = {
      ...a,
      tourId: a.tourId || undefined,
      body: textToBody(bodyEn, bodyTh),
      tips: tipList.length ? tipList : undefined,
      facts: factList.length ? factList : undefined,
      cover: cleanPhoto(a.cover),
    };
    if (!article.cover) delete article.cover;
    return article;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const article = build();
    if (!/^[\w-]+$/.test(article.id)) return setError('ID ใช้ได้เฉพาะ a-z 0-9 _ -');
    if (article.facts?.some((f) => !f.label.en || !f.value.en)) {
      return setError('ข้อมูลสรุปแต่ละบรรทัดต้องมีอย่างน้อย: ไอคอน | หัวข้อ EN | หัวข้อ TH | ค่า EN');
    }
    const changes = isNew ? [] : diffFields(initial, article, ARTICLE_LABELS, ARTICLE_VALUES);
    if (!isNew && changes.length === 0) return setError('ยังไม่มีการแก้ไข');
    const ok = await confirm({
      title: isNew ? 'เพิ่มบทความ?' : 'บันทึกการแก้ไขบทความ?',
      message: isNew
        ? `"${article.title.th || article.title.en}" จะแสดงบนหน้าเว็บทันที`
        : `แก้ไข ${changes.length} ช่อง — มีผลบนหน้าเว็บทันที`,
      details: isNew ? [`ID: ${article.id}`, `หมวด: ${article.category}`, `${article.body?.length ?? 0} ย่อหน้า`] : changes,
      warnings: !isNew && article.id !== initial.id ? [`เปลี่ยน ID จาก "${initial.id}"`] : undefined,
      confirmLabel: isNew ? 'เพิ่มบทความ' : 'บันทึก',
    });
    if (!ok) return;
    try {
      onSave(article);
    } catch (err) {
      setError(err instanceof DuplicateIdError ? `ID "${err.id}" มีอยู่แล้ว` : String(err));
    }
  };

  // กดย้อนกลับ / เปลี่ยนแท็บ / ปิดหน้า ขณะมีการแก้ไขค้าง → ถามก่อน
  useLeaveGuard(() => diffFields(initial, build(), ARTICLE_LABELS, ARTICLE_VALUES));

  /** ยกเลิก — ถ้ามีการแก้ไขที่ยังไม่บันทึก ถามก่อนทิ้ง */
  const cancel = async () => {
    const changes = diffFields(initial, build(), ARTICLE_LABELS, ARTICLE_VALUES);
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
        <h2>{isNew ? 'เพิ่มบทความ' : `แก้ไขบทความ ${initial.id}`}</h2>
        <span className="adm-sp" />
        <button type="button" onClick={cancel}>ยกเลิก</button>
        <button type="submit" className="pri">บันทึก</button>
      </div>
      {error && <p className="adm-err">{error}</p>}

      <fieldset>
        <legend>ข้อมูลบทความ</legend>
        <Field label="ID">
          <input required value={a.id} onChange={(e) => set('id', e.target.value.trim())} />
        </Field>
        <Field label="หมวด">
          <select value={a.category} onChange={(e) => set('category', e.target.value as CategoryKey)}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="เวลาอ่าน (นาที)">
          <input type="number" min={1} value={a.readMinutes} onChange={(e) => set('readMinutes', Number(e.target.value))} />
        </Field>
        <Field label="สร้างเมื่อ" hint="ISO 8601 เช่น 2026-11-18T09:30:00+07:00">
          <input value={a.createdAt ?? ''} onChange={(e) => set('createdAt', e.target.value || undefined)} />
        </Field>
        <Field label="ลายโปสเตอร์ (0-4)">
          <input type="number" min={0} max={4} value={a.variant} onChange={(e) => set('variant', Number(e.target.value))} />
        </Field>
        <Field label="ทัวร์ที่เกี่ยวข้อง">
          <select value={a.tourId ?? ''} onChange={(e) => set('tourId', e.target.value)}>
            <option value="">— ไม่มี —</option>
            {tours.map((t) => (
              <option key={t.id} value={t.id}>{t.code} · {t.title.th}</option>
            ))}
          </select>
        </Field>
        <LocField label="หัวข้อ" required value={a.title} onChange={(v) => set('title', v)} />
        <LocField label="คำโปรย" multiline value={a.excerpt} onChange={(v) => set('excerpt', v)} />
        <LocField label="ผู้เขียน" value={a.author} onChange={(v) => set('author', v)} />
      </fieldset>

      <fieldset>
        <legend>รูปหน้าปก</legend>
        <CoverField label="รูปหน้าปก (การ์ดบทความ + หัวบทความ) — ไม่ใส่จะใช้ลายโปสเตอร์" value={a.cover} onChange={(p) => set('cover', p)} />
      </fieldset>

      <fieldset>
        <legend>เนื้อหา (ย่อหน้าคั่นด้วยบรรทัดว่าง)</legend>
        <div className="adm-f wide">
          <div className="adm-loc">
            <textarea rows={12} placeholder="EN" value={bodyEn} onChange={(e) => setBodyEn(e.target.value)} />
            <textarea rows={12} placeholder="TH" value={bodyTh} onChange={(e) => setBodyTh(e.target.value)} />
          </div>
        </div>
        <Field label="เคล็ดลับ" hint="บรรทัดละรายการ: EN | TH" wide>
          <textarea rows={4} value={tips} onChange={(e) => setTips(e.target.value)} />
        </Field>
        <Field label="ข้อมูลสรุป (กล่องด้านข้าง)" hint="บรรทัดละรายการ: ไอคอน | หัวข้อ EN | หัวข้อ TH | ค่า EN | ค่า TH  เช่น 🗓 | Best time | ช่วงที่ดีที่สุด | Mar–May | มี.ค.–พ.ค." wide>
          <textarea rows={4} value={facts} onChange={(e) => setFacts(e.target.value)} />
        </Field>
      </fieldset>
    </form>
  );
}
