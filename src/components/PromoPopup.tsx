import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { PROMO_POPUP } from '../data/promoPopup';
import { findCountry } from '../data/tours';
import { rememberHomeScroll, tourHref } from '../hooks/useTourRoute';
import { useI18n } from '../i18n';
import { onSaleTours } from '../services/admin';
import { storage } from '../services/storage';
import { discountPct, nextDeparture, todayBangkok } from '../utils/calendar';

const SEEN_KEY = 'napaii_promo_popup_seen';
const SESSION_KEY = 'napaii_promo_popup_session';

interface Seen {
  campaign: string;
  day: string;
}

/** เคยเห็นป๊อปอัปแคมเปญนี้แล้วหรือยัง ตามความถี่ที่ตั้งไว้ */
function alreadySeen(campaign: string): boolean {
  const { frequency } = PROMO_POPUP;
  if (frequency === 'always') return false;
  if (frequency === 'session') {
    try {
      return sessionStorage.getItem(SESSION_KEY) === campaign;
    } catch {
      return false;
    }
  }
  const seen = storage.get<Seen | null>(SEEN_KEY, null);
  if (!seen || seen.campaign !== campaign) return false;
  return frequency === 'once' || seen.day === todayBangkok();
}

function markSeen(campaign: string): void {
  storage.set(SEEN_KEY, { campaign, day: todayBangkok() } satisfies Seen);
  try {
    sessionStorage.setItem(SESSION_KEY, campaign);
  } catch {
    // sessionStorage ใช้ไม่ได้ — ข้าม
  }
}

/** ป๊อปอัปโฆษณาตอนเปิดเว็บ (ความถี่ตาม PROMO_POPUP.frequency) — ตั้งค่าใน src/data/promoPopup.ts */
export function PromoPopup({ ready }: { ready: boolean }) {
  const { t, loc, price, dateFull } = useI18n();
  const [open, setOpen] = useState(false);

  // ทัวร์ที่ลดราคามากที่สุด 3 อันดับ (เท่ากันเลือกที่ประหยัดเป็นเงินมากกว่า) — ไม่มีโปรเลย = ไม่แสดงป๊อปอัป
  const deals = useMemo(
    () =>
      // ใช้ข้อมูลจาก admin (ทัวร์ที่เปิดขายจริง ไม่รวม draft) ให้ตรงกับหน้าเว็บ
      onSaleTours().filter((x) => discountPct(x) > 0)
        .sort((a, b) => discountPct(b) - discountPct(a) || b.originalPrice! - b.price - (a.originalPrice! - a.price))
        .slice(0, PROMO_POPUP.maxDeals),
    [],
  );
  const top = deals[0];
  const maxOff = top ? discountPct(top) : 0;

  /** แคมเปญ + ทัวร์ที่ลดแรงสุด — ทัวร์อันดับ 1 เปลี่ยนเมื่อไร = ข่าวใหม่ เด้งใหม่ทันที */
  const campaign = `${PROMO_POPUP.id}:${top?.id ?? ''}`;

  useEffect(() => {
    if (!ready || !PROMO_POPUP.enabled || maxOff <= 0) return;
    if (alreadySeen(campaign)) return;
    const timer = window.setTimeout(() => setOpen(true), PROMO_POPUP.delayMs);
    return () => window.clearTimeout(timer);
  }, [ready, maxOff, campaign]);

  const close = () => {
    rememberHomeScroll();
    setOpen(false);
    markSeen(campaign);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="pp-root" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="pp-card pp-multi" role="dialog" aria-modal="true" aria-labelledby="pp-title">
        <button type="button" className="pp-x" aria-label={t('auth.close')} onClick={close}>
          ×
        </button>

        {/* หัวป๊อปอัป: แคมเปญ + ส่วนลดสูงสุด */}
        <div className="pp-head">
          <span className="pp-head-burst" aria-hidden="true">
            <small>{t('promo.save')}</small>
            {maxOff}%
          </span>
          <div>
            <span className="pp-eyebrow">🎁 {loc(PROMO_POPUP.eyebrow)}</span>
            <h2 id="pp-title">{loc(PROMO_POPUP.title).replace('{n}', String(maxOff))}</h2>
            <p>{loc(PROMO_POPUP.text)}</p>
          </div>
        </div>

        {/* การ์ดทัวร์ที่ลดราคา 2–3 ใบ (อันดับ 1 เด่นที่สุด) */}
        <div className="pp-deals">
          {deals.map((x, i) => {
            const next = nextDeparture(x);
            return (
              <a key={x.id} className={`pp-dc${i === 0 ? ' pp-dc-top' : ''}`} href={tourHref(x.id)} onClick={close}>
                <span className="pp-dc-img">
                  {x.cover && <img src={x.cover.src} alt="" loading="lazy" />}
                  <span className="pp-dc-off">{t('promo.pct', { n: discountPct(x) })}</span>
                  {i === 0 && <span className="pp-dc-best">🔥 {t('city.best')}</span>}
                </span>
                <span className="pp-dc-body">
                  <b>{loc(x.title)}</b>
                  <small>
                    {findCountry(x.country).flag} {loc(findCountry(x.country).name)} · {t('tour.days', { d: x.days })}
                    {next && ` · ${dateFull(next)}`}
                  </small>
                  <span className="pp-dc-price">
                    <s>{price(x.originalPrice!)}</s>
                    <strong>{price(x.price)}</strong>
                  </span>
                  <span className="pp-dc-save">{t('promo.saveAmount', { amount: price(x.originalPrice! - x.price) })}</span>
                </span>
              </a>
            );
          })}
        </div>

        <div className="pp-foot">
          <a className="btn pp-cta" href={PROMO_POPUP.href} onClick={close}>
            {loc(PROMO_POPUP.cta)} ›
          </a>
          <button type="button" className="pp-later" onClick={close}>
            {t('promoPopup.later')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
