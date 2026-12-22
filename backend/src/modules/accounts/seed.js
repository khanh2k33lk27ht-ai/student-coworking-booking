import 'dotenv/config';
import { ROLE } from '../../../../contracts/domain.js';
import { closePool, withTransaction } from '../../config/database.js';
import { validateOperation } from '../../http/validation.js';
import { hashPassword } from './password.js';

// Local demo only. Do not reset or elevate any pre-existing account.
const accounts = [
  ['ADMIN', 'Quản trị viên', ROLE.ADMIN],
  ['STUDENT1', 'Sinh viên 1', ROLE.STUDENT],
  ['STUDENT2', 'Sinh viên 2', ROLE.STUDENT],
];
try {
  const entries = [];
  for (const [key, fullName, role] of accounts) {
    const { body } = validateOperation('register', { body: {
      email: process.env['DEMO_' + key + '_EMAIL'] ?? key.toLowerCase() + '@example.invalid',
      password: process.env['DEMO_' + key + '_PASSWORD'], fullName,
    } });
    entries.push([body.email, fullName, role, await hashPassword(body.password)]);
  }
  if (new Set(entries.map(row => row[0])).size !== entries.length) throw new Error('Duplicate demo email');
  const created = await withTransaction(async tx => {
    let count = 0;
    for (const entry of entries) {
      const result = await tx.query(`
        INSERT INTO users(email,full_name,role,password_hash) VALUES ($1,$2,$3,$4)
        ON CONFLICT (email) DO NOTHING`, entry);
      if (!result.rowCount) {
        const { rows: [existing] } = await tx.query('SELECT role FROM users WHERE email=$1', [entry[0]]);
        if (existing?.role !== entry[2]) throw new Error('Conflicting demo role');
      }
      count += result.rowCount;
    }
    return count;
  });
  console.log('Số tài khoản mới:', created);
} catch (error) {
  console.error('Không thể tạo tài khoản mẫu. Kiểm tra DATABASE_URL, migration, email và mật khẩu DEMO_*.', error.code || error.name);
  process.exitCode = 1;
} finally {
  await closePool();
}
