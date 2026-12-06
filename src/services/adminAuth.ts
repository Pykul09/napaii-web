import { storage } from './storage';

/**
 * ระบบ login ของแอดมิน — แยกจากบัญชีลูกค้าโดยสิ้นเชิง เข้าด้วย Admin ID + รหัสผ่าน
 *
 * เวอร์ชันนี้ (ชั้นที่ 1 — ฝั่งหน้าเว็บ):
 * - บัญชีแอดมินตั้งใน VITE_ADMIN_ACCOUNTS เป็น hash แบบ PBKDF2-SHA256 (สร้างด้วย `npm run admin:hash`)
 *   ไม่มีรหัสผ่านตัวจริงอยู่ในโค้ด
 * - session หมดอายุอัตโนมัติ และล็อกชั่วคราวเมื่อใส่รหัสผิดหลายครั้ง
 * ข้อจำกัด: ทุกอย่างทำงานในเบราว์เซอร์ คนที่ชำนาญยังข้ามได้ — ป้องกันจริงต้องตรวจที่ backend
 *
 * เมื่อมี backend: เขียน class ใหม่ที่ implements AdminAuthService
 * (เช่น POST /admin/login → เซิร์ฟเวอร์ตั้ง httpOnly cookie) แล้วสลับ export `adminAuth` ด้านล่าง
 */
export interface AdminSession {
  id: string;
  /** เวลาหมดอายุ (ms since epoch) */
  expiresAt: number;
}

export type AdminAuthErrorCode = 'BAD_CREDENTIALS' | 'LOCKED' | 'NOT_CONFIGURED';

export class AdminAuthError extends Error {
  constructor(
    public readonly code: AdminAuthErrorCode,
    /** สำหรับ LOCKED: ปลดล็อกเมื่อไร (ms since epoch) */
    public readonly until?: number,
  ) {
    super(code);
    this.name = 'AdminAuthError';
  }
}

export interface AdminAuthService {
  getSession(): AdminSession | null;
  signIn(id: string, password: string): Promise<AdminSession>;
  signOut(): void;
  /** มีบัญชีแอดมินตั้งค่าไว้หรือยัง */
  isConfigured(): boolean;
}

/** อายุ session */
export const SESSION_HOURS = 8;
/** ใส่รหัสผิดได้กี่ครั้งก่อนล็อก */
export const MAX_ATTEMPTS = 5;
/** ล็อกนานเท่าไร */
export const LOCK_MINUTES = 5;

const SESSION_KEY = 'napaii_admin_session';
const ATTEMPTS_KEY = 'napaii_admin_attempts';

interface Account {
  id: string;
  iterations: number;
  salt: Uint8Array;
  hash: string;
}

interface Attempts {
  count: number;
  lockedUntil: number;
}

const hexToBytes = (hex: string): Uint8Array => new Uint8Array((hex.match(/../g) ?? []).map((b) => parseInt(b, 16)));
const bytesToHex = (bytes: ArrayBuffer): string => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * รูปแบบ VITE_ADMIN_ACCOUNTS: รายการคั่นด้วย , แต่ละรายการคือ id:iterations:saltHex:hashHex
 * (ให้ `npm run admin:hash -- <id> <password>` สร้างให้ อย่าเขียนเอง)
 */
function parseAccounts(raw: string | undefined): Account[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap((entry) => {
      const [id, iter, salt, hash] = entry.split(':');
      const iterations = Number(iter);
      if (!id || !iterations || !salt || !hash) {
        console.warn('[admin] VITE_ADMIN_ACCOUNTS มีรายการที่รูปแบบไม่ถูกต้อง — ข้าม');
        return [];
      }
      return [{ id: id.toLowerCase(), iterations, salt: hexToBytes(salt), hash: hash.toLowerCase() }];
    });
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return bytesToHex(bits);
}

/** เทียบสตริงแบบใช้เวลาเท่ากันทุกกรณี */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** salt หลอกสำหรับ ID ที่ไม่มีอยู่ — ให้ใช้เวลาตรวจเท่ากัน จะได้เดาไม่ได้ว่า ID ไหนมีจริง */
const DUMMY_SALT = new Uint8Array(16);

class LocalAdminAuthService implements AdminAuthService {
  private readonly accounts = parseAccounts(import.meta.env.VITE_ADMIN_ACCOUNTS);

  isConfigured(): boolean {
    return this.accounts.length > 0;
  }

  getSession(): AdminSession | null {
    const s = storage.get<AdminSession | null>(SESSION_KEY, null);
    // session ต้องเป็นของบัญชีที่ยังมีอยู่ และยังไม่หมดอายุ
    if (!s || s.expiresAt <= Date.now() || !this.accounts.some((a) => a.id === s.id)) {
      if (s) this.signOut();
      return null;
    }
    return s;
  }

  async signIn(rawId: string, password: string): Promise<AdminSession> {
    if (!this.isConfigured()) throw new AdminAuthError('NOT_CONFIGURED');

    const attempts = storage.get<Attempts>(ATTEMPTS_KEY, { count: 0, lockedUntil: 0 });
    if (attempts.lockedUntil > Date.now()) throw new AdminAuthError('LOCKED', attempts.lockedUntil);

    const id = rawId.trim().toLowerCase();
    const account = this.accounts.find((a) => a.id === id);
    const hash = await pbkdf2(password, account?.salt ?? DUMMY_SALT, account?.iterations ?? 210_000);
    const ok = !!account && safeEqual(hash, account.hash);

    if (!ok) {
      const count = attempts.lockedUntil && attempts.lockedUntil <= Date.now() ? 1 : attempts.count + 1;
      if (count >= MAX_ATTEMPTS) {
        const lockedUntil = Date.now() + LOCK_MINUTES * 60_000;
        storage.set(ATTEMPTS_KEY, { count: 0, lockedUntil });
        throw new AdminAuthError('LOCKED', lockedUntil);
      }
      storage.set(ATTEMPTS_KEY, { count, lockedUntil: 0 });
      throw new AdminAuthError('BAD_CREDENTIALS');
    }

    storage.set(ATTEMPTS_KEY, { count: 0, lockedUntil: 0 });
    const session: AdminSession = { id, expiresAt: Date.now() + SESSION_HOURS * 3600_000 };
    storage.set(SESSION_KEY, session);
    return session;
  }

  signOut(): void {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      storage.set(SESSION_KEY, null);
    }
  }
}

export const adminAuth: AdminAuthService = new LocalAdminAuthService();

/**
 * path ลับของหน้าแอดมิน (ไม่มี # และ /) จาก VITE_ADMIN_PATH
 * - ไม่ตั้งค่า: ตอน dev ใช้ 'admin' / ตอน build จริงปิดหน้าแอดมิน (null)
 * - ใช้ได้เฉพาะ a-z 0-9 - _
 */
export const ADMIN_PATH: string | null = (() => {
  const raw = (import.meta.env.VITE_ADMIN_PATH ?? '').trim().replace(/^[#/]+|\/+$/g, '');
  if (raw && /^[\w-]+$/.test(raw)) return raw;
  if (raw) console.warn('[admin] VITE_ADMIN_PATH ใช้ได้เฉพาะ a-z 0-9 - _ — ปิดหน้าแอดมิน');
  return import.meta.env.DEV && !raw ? 'admin' : null;
})();
