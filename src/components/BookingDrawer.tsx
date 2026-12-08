import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useToast } from '../context/ToastContext';
import { isComingSoon } from '../utils/calendar';
import { tourPriceText } from '../utils/format';
import { useI18n } from '../i18n';
import type { TourItem } from '../types';
import { tourHref } from '../hooks/useTourRoute';
import { CALL_CENTER, LINE_ADD_FRIEND_URL, lineOaMessageUrl } from '../utils/line';
import { LineIcon } from './LineIcon';
import { TripRequestForm } from './TripRequestForm';

/** มือถือ/แท็บเล็ต (มีแอป LINE ที่เปิดลิงก์ส่งข้อความได้) */
const isPhone = (): boolean =>
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));

/** ลิงก์หน้าทัวร์แบบเต็ม (ใส่ในข้อความจองให้เจ้าหน้าที่กดดูได้) */
const tourLink = (x: TourItem): string => `${window.location.origin}${window.location.pathname}${tourHref(x.id)}`;

/** ประเภทคำขอเมื่อไม่ได้จองทัวร์ที่มีอยู่: ทริปส่วนตัว หรือ ทริปกลุ่ม */
export type TripRequest = 'private' | 'group';

interface Props {
  /** ทัวร์ที่จะจอง — ไม่ส่ง = โหมด "ขอทริปส่วนตัว/กลุ่ม" (ไม่มีสรุปทัวร์ และใช้ข้อความ LINE ตาม request) */
  tour?: TourItem;
  departure?: string;
  request?: TripRequest;
  open: boolean;
  onClose: () => void;
}

/** แผงที่เลื่อนออกมาจากด้านขวา: เลือกจองทาง LINE หรือโทร Call Center (ใช้ทั้งจองทัวร์ และขอทริปส่วนตัว) */
export function BookingDrawer({ tour, departure, request = 'private', open, onClose }: Props) {
  const { t, loc, dateRange, price } = useI18n();
  const toast = useToast();
  /** คอมพิวเตอร์: แสดง QR ให้สแกนด้วยมือถือแทนการเปิดลิงก์ (ลิงก์ส่งข้อความ LINE ใช้ได้เฉพาะแอปบนมือถือ) */
  const [qr, setQr] = useState<{ img: string; message: string } | null>(null);

  // ปิดแผง / เปลี่ยนทัวร์ → กลับไปหน้าเลือกช่องทาง
  useEffect(() => {
    if (!open) setQr(null);
  }, [open, tour]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  const date = tour && departure ? dateRange(departure, tour.days) : '';
  /** ทัวร์ที่กำลังจะเปิดขาย → แผงนี้ใช้ "ฝากติดตาม" แทนการจอง */
  const soon = !!tour && isComingSoon(tour);

  /** ข้อความจองที่พิมพ์ไว้ให้ลูกค้า (รหัสทัวร์ ชื่อ วันเดินทาง ราคา และลิงก์หน้าทัวร์) */
  const bookingMessage = (x: TourItem): string => {
    const link = tourLink(x);
    return [
      t(soon ? 'booking.msgNotify' : 'booking.msgBook'),
      `🏷 ${t('tour.code')}: ${x.code}`,
      `✈ ${loc(x.title)}`,
      date && `📅 ${date}`,
      `💰 ${soon ? t('upcoming.priceSoon') : `${price(x.price)} /${t('promo.person')}`}`,
      `🔗 ${link}`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  /**
   * ส่งข้อความเข้า LINE OA (ลูกค้ากดส่งเอง) + คัดลอกข้อความไว้ด้วย
   * - มือถือ: เปิดแอป LINE เข้าแชท Napaii พร้อมข้อความเต็มพิมพ์รอไว้
   * - คอมพิวเตอร์: แสดง QR (ข้อความฉบับย่อ ไม่ให้ QR แน่นจนสแกนยาก) ให้สแกนด้วยมือถือ
   */
  const sendLine = async (message: string, short: string) => {
    navigator.clipboard?.writeText(message).catch(() => undefined);
    if (isPhone()) {
      window.open(lineOaMessageUrl(message) ?? LINE_ADD_FRIEND_URL, '_blank', 'noopener,noreferrer');
      toast(t('booking.copied'));
      return;
    }
    const url = lineOaMessageUrl(short) ?? LINE_ADD_FRIEND_URL;
    try {
      const img = await QRCode.toDataURL(url, { width: 520, margin: 1, errorCorrectionLevel: 'L' });
      setQr({ img, message });
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  // จองทัวร์ / แจ้งเตือนเปิดจอง: ข้อความทัวร์ (รหัส ชื่อ วันเดินทาง ราคา ลิงก์)
  const bookLine = () => {
    if (!tour) return;
    const short = `${t(soon ? 'booking.msgNotify' : 'booking.msgBook')} ${tour.code}${date ? ` (${date})` : ''}\n${tourLink(tour)}`;
    sendLine(bookingMessage(tour), short);
  };

  return createPortal(
    <div className={`bk-root${open ? ' show' : ''}`} aria-hidden={!open} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="bk-panel" role="dialog" aria-modal="true" aria-labelledby="bk-title">
        <div className="bk-head">
          <h2 id="bk-title">{t(tour ? (soon ? 'soon.notifyTitle' : 'booking.title') : request === 'group' ? 'groupTrip.title' : 'privateTrip.title')}</h2>
          <button type="button" className="bk-x" aria-label={t('auth.close')} onClick={onClose}>
            ×
          </button>
        </div>

        {/* สรุปทัวร์ที่กำลังจะจอง */}
        {tour && (
          <div className="bk-sum">
            {tour.cover && <img src={tour.cover.src} alt="" />}
            <div>
              <b>{loc(tour.title)}</b>
              <span>
                {t('tour.code')}: <code>{tour.code}</code>
              </span>
              <span>📅 {date}</span>
              <span className="bk-price">{tourPriceText(tour, price)}</span>
            </div>
          </div>
        )}

        <p className="bk-sub">{t(tour ? (soon ? 'soon.notifySub' : 'booking.sub') : request === 'group' ? 'groupTrip.sub' : 'privateTrip.sub')}</p>

        {qr ? (
          // คอมพิวเตอร์: สแกน QR ด้วยมือถือ → LINE เปิดแชทพร้อมข้อความจอง
          <div className="bk-qr">
            <p className="bk-qr-title">📱 {t('booking.qrTitle')}</p>
            <img src={qr.img} alt={t('booking.qrAlt')} width={220} height={220} />
            <ol className="bk-qr-steps">
              <li>{t('booking.qrStep1')}</li>
              <li>{t('booking.qrStep2')}</li>
              <li>{t('booking.qrStep3')}</li>
            </ol>
            <div className="bk-qr-actions">
              <button
                type="button"
                className="btn sm"
                onClick={() =>
                  navigator.clipboard?.writeText(qr.message).then(
                    () => toast(t('booking.msgCopied')),
                    () => toast(t('detail.copyFailed')),
                  )
                }
              >
                📋 {t('booking.copyMsg')}
              </button>
              <a className="btn ghost sm" href={LINE_ADD_FRIEND_URL} target="_blank" rel="noopener noreferrer">
                <LineIcon /> {t('contact.addLine')}
              </a>
            </div>
            <button type="button" className="bk-qr-back" onClick={() => setQr(null)}>
              ← {t('booking.qrBack')}
            </button>
          </div>
        ) : (
          <>
          {/* ขอทริปส่วนตัว/กลุ่ม: ฟอร์มกรองความต้องการ แล้วส่งสรุปเข้า LINE */}
          {!tour && <TripRequestForm key={request} request={request} onSubmit={sendLine} />}
          {tour && (
          <button type="button" className="bk-opt bk-line" onClick={bookLine}>
            <span className="bk-ic">
              <LineIcon />
            </span>
            <span className="bk-txt">
              <b>{t('detail.bookLine')}</b>
              <small>{t('booking.lineSub')}</small>
            </span>
            <span aria-hidden="true">›</span>
          </button>
          )}

          {CALL_CENTER ? (
            <a className="bk-opt bk-call" href={`tel:${CALL_CENTER.replace(/[^\d+]/g, '')}`}>
              <span className="bk-ic">📞</span>
              <span className="bk-txt">
                <b>{t('booking.call')}</b>
                <small>{CALL_CENTER}</small>
              </span>
              <span aria-hidden="true">›</span>
            </a>
          ) : (
            <button type="button" className="bk-opt bk-call" onClick={() => toast(t('booking.callMissing'))}>
              <span className="bk-ic">📞</span>
              <span className="bk-txt">
                <b>{t('booking.call')}</b>
                <small>{t('booking.callSub')}</small>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          )}
          </>
        )}

        {/* กล่องเตือนให้แจ้งรหัสทัวร์ — แทรกรหัสเป็นป้ายเด่นกลางประโยค (เฉพาะตอนจองทัวร์) */}
        {tour && (
          <p className="bk-note">
            <span className="bk-note-ic" aria-hidden="true">
              💡
            </span>
            <span>
              {t('booking.note', { code: tour.code })
                .split(tour.code)
                .flatMap((part, i) => (i === 0 ? [part] : [<b key={i}>{tour.code}</b>, part]))}
            </span>
          </p>
        )}
      </aside>
    </div>,
    document.body,
  );
}
