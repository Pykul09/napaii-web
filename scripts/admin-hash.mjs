#!/usr/bin/env node
/**
 * สร้างค่าบัญชีแอดมินสำหรับ VITE_ADMIN_ACCOUNTS (PBKDF2-SHA256)
 *
 *   npm run admin:hash -- <admin-id>
 *
 * จะถามรหัสผ่าน (ไม่แสดงบนจอ) แล้วพิมพ์ค่า id:iterations:salt:hash
 * นำไปใส่ใน .env.local — หลายคนให้คั่นด้วย ,
 */
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';

const ITERATIONS = 210_000;
const MIN_LENGTH = 12;

const id = (process.argv[2] ?? '').trim().toLowerCase();
if (!/^[\w.-]+$/.test(id)) {
  console.error('ใช้: npm run admin:hash -- <admin-id>   (ID ใช้ได้เฉพาะ a-z 0-9 . _ -)');
  process.exit(1);
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

// อ่านรหัสจาก stdin แบบ pipe ได้ด้วย (ใช้ใน script อัตโนมัติ)
async function readPassword() {
  if (!process.stdin.isTTY) {
    let data = '';
    for await (const chunk of process.stdin) data += chunk;
    return data.replace(/\r?\n$/, '');
  }
  const a = await askHidden('รหัสผ่าน: ');
  const b = await askHidden('ยืนยันรหัสผ่าน: ');
  if (a !== b) {
    console.error('รหัสผ่านไม่ตรงกัน');
    process.exit(1);
  }
  return a;
}

const password = await readPassword();
if (password.length < MIN_LENGTH) {
  console.error(`รหัสผ่านต้องยาวอย่างน้อย ${MIN_LENGTH} ตัวอักษร`);
  process.exit(1);
}

const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
console.log(`${id}:${ITERATIONS}:${salt.toString('hex')}:${hash.toString('hex')}`);
