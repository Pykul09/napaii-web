/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** LINE Official Account ID เช่น @napaii (ใช้กับปุ่ม "จองทาง LINE") */
  readonly VITE_LINE_OA_ID?: string;
  /** เบอร์ Call Center เช่น 02-123-4567 (ปุ่มโทรในแผงจองทัวร์) */
  readonly VITE_CALL_CENTER?: string;
  /** path ลับของหน้าแอดมิน เช่น ops-7f3k9q (เปิดที่ #/ops-7f3k9q) — ไม่ตั้ง = dev ใช้ admin / production ปิด */
  readonly VITE_ADMIN_PATH?: string;
  /** บัญชีแอดมิน id:iterations:salt:hash คั่นด้วย , — สร้างด้วย npm run admin:hash */
  readonly VITE_ADMIN_ACCOUNTS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
