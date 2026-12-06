import { useEffect, useState, type FormEvent } from 'react';
import { adminStore } from '../../services/admin';
import {
  adminAuth,
  AdminAuthError,
  LOCK_MINUTES,
  MAX_ATTEMPTS,
  SESSION_HOURS,
  type AdminSession,
} from '../../services/adminAuth';
import { ArticlesAdmin } from './ArticlesAdmin';
import { ConfirmProvider, useConfirm } from './confirm';
import { adminNavigate, publicUrl, useAdminLocation } from './router';
import { ToursAdmin } from './ToursAdmin';

/**
 * หน้าแอดมิน (path ลับจาก VITE_ADMIN_PATH) — จัดการทัวร์และบทความ (เพิ่ม / แก้ไข / ลบ)
 * เข้าด้วย Admin ID + รหัสผ่าน (แยกจากบัญชีลูกค้า) หน้าตาเรียบ ๆ ไม่ใช้ระบบแปลภาษา
 */
export function AdminPage() {
  const [session, setSession] = useState<AdminSession | null>(() => adminAuth.getSession());

  // ออกจากระบบอัตโนมัติเมื่อ session หมดอายุ
  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => {
      adminAuth.signOut();
      setSession(null);
    }, Math.max(0, session.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session]);

  if (!session) return <AdminLogin onSignedIn={setSession} />;
  return (
    <ConfirmProvider>
      <AdminConsole
        session={session}
        onSignOut={() => {
          adminAuth.signOut();
          setSession(null);
        }}
      />
    </ConfirmProvider>
  );
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

function AdminLogin({ onSignedIn }: { onSignedIn: (s: AdminSession) => void }) {
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!adminAuth.isConfigured()) {
    return (
      <div className="adm adm-login">
        <h1>Admin</h1>
        <p className="adm-err">ยังไม่ได้ตั้งบัญชีแอดมิน</p>
        <p className="adm-mut">
          รัน <code>npm run admin:hash -- &lt;admin-id&gt;</code> แล้วนำผลลัพธ์ไปใส่ <code>VITE_ADMIN_ACCOUNTS</code> ใน
          .env.local จากนั้นรีสตาร์ต dev server
        </p>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSignedIn(await adminAuth.signIn(id, password));
    } catch (err) {
      setPassword('');
      if (err instanceof AdminAuthError && err.code === 'LOCKED') {
        setError(`ใส่รหัสผิด ${MAX_ATTEMPTS} ครั้ง — ล็อก ${LOCK_MINUTES} นาที (ลองใหม่หลัง ${clock(err.until ?? 0)})`);
      } else {
        // ไม่บอกว่าผิดที่ ID หรือรหัสผ่าน
        setError('Admin ID หรือรหัสผ่านไม่ถูกต้อง');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm adm-login">
      <form onSubmit={submit}>
        <h1>Admin</h1>
        <label className="adm-f">
          <span>Admin ID</span>
          <input autoFocus required autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} />
        </label>
        <label className="adm-f">
          <span>รหัสผ่าน</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="adm-err">{error}</p>}
        <button type="submit" className="pri" disabled={busy}>
          {busy ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}
        </button>
      </form>
    </div>
  );
}

function AdminConsole({ session, onSignOut }: { session: AdminSession; onSignOut: () => void }) {
  const { tab, id } = useAdminLocation();
  // เปลี่ยน key เพื่อโหลดรายการใหม่หลังรีเซ็ตข้อมูล
  const [version, setVersion] = useState(0);
  const confirm = useConfirm();

  const onReset = async () => {
    const ok = await confirm({
      title: 'รีเซ็ตข้อมูลทั้งหมด?',
      message: 'ทัวร์และบทความทั้งหมดจะกลับไปเป็นข้อมูลตัวอย่าง การแก้ไข เพิ่ม และลบทั้งหมดจะหายไป ย้อนกลับไม่ได้',
      details: [`ทัวร์ ${adminStore.tours.list().length} รายการ`, `บทความ ${adminStore.articles.list().length} รายการ`],
      warnings: ['แนะนำให้กด Export JSON เก็บไว้ก่อน'],
      confirmLabel: 'รีเซ็ต',
      danger: true,
    });
    if (!ok) return;
    adminStore.reset();
    setVersion((v) => v + 1);
  };

  const onExport = () => {
    const data = { tours: adminStore.tours.list(), articles: adminStore.articles.list() };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `napaii-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="adm">
      <header className="adm-head">
        <h1>Napaii Admin</h1>
        <nav>
          <button type="button" className={tab === 'tours' ? 'on' : ''} onClick={() => adminNavigate('tours')}>ทัวร์</button>
          <button type="button" className={tab === 'articles' ? 'on' : ''} onClick={() => adminNavigate('articles')}>บทความ</button>
        </nav>
        <span className="adm-sp" />
        <button type="button" onClick={onExport}>Export JSON</button>
        <button type="button" onClick={onReset}>รีเซ็ตข้อมูล</button>
        <a href={publicUrl()} target="_blank" rel="noopener noreferrer">ดูหน้าเว็บ ↗</a>
        <span className="adm-mut" title={`session ${SESSION_HOURS} ชม.`}>
          {session.id} · หมดอายุ {clock(session.expiresAt)}
        </span>
        <button type="button" onClick={onSignOut}>ออกจากระบบ</button>
      </header>
      <p className="adm-note">
        เวอร์ชันสาธิต: ข้อมูลเก็บใน localStorage ของเบราว์เซอร์นี้เท่านั้น — ต่อ API จริงได้ที่ src/services/admin.ts
      </p>
      {tab === 'tours' ? <ToursAdmin key={`t${version}`} editId={id} /> : <ArticlesAdmin key={`a${version}`} editId={id} />}
    </div>
  );
}
