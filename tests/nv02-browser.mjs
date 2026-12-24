// Optional Playwright smoke test, only for a dedicated local test instance with one active seat in space 1.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const env = process.env;
const base = new URL(env.NV02_TEST_ORIGIN);
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
assert.equal(env.NV02_TEST_FIXTURE,'one-seat');
const { chromium } = createRequire(import.meta.url)(env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({ channel:env.NV02_BROWSER || 'msedge', headless:true });
const errors = [];
const date = new Intl.DateTimeFormat('sv-SE',{ timeZone:'Asia/Ho_Chi_Minh' })
  .format(Date.now()+Number(env.NV02_DAY || 1)*86400000);
const button = (p,name) => p.getByRole('button',{name,exact:true});
async function login(key, width=1366) {
  const page = await browser.newPage({ baseURL:base.origin, viewport:{width,height:860} });
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    if (r.status() >= 400 && ![401,404].includes(r.status())) errors.push([r.status(), r.url()]);
  });
  await page.goto('/auth');
  await page.locator('input[name=email]').fill(key.toLowerCase()+'@example.invalid');
  await page.locator('input[name=password]').fill(env['DEMO_'+key+'_PASSWORD']);
  await button(page,'Đăng nhập').click();
  await page.waitForURL(key==='ADMIN'?'**/admin/**':'**/discovery*');
  return page;
}
async function capture(page, name) {
  await page.screenshot({ path:join(tmpdir(),'nv02-'+name+'.png'),fullPage:true });
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),name);
}
async function discover(page) {
  await page.goto('/student/discovery?spaceId=1&slotId=1&date='+date);
  await page.locator('#disc-end').selectOption('2');
  await page.getByText(/08:00 – 10:00/).first().waitFor();
}
try {
  const owner = await login('STUDENT1');
  await discover(owner);
  await owner.getByRole('button',{name:/G01.*Trống/}).first().click();
  await button(owner,'Tiếp tục →').click();
  await owner.getByText('08:00 – 10:00').waitFor();
  await owner.reload();
  await owner.getByText('08:00 – 10:00').waitFor();
  await button(owner,'Xác nhận đặt chỗ').click();
  await button(owner,'Hủy đơn').first().waitFor();
  const student = await login('STUDENT2',390);
  await discover(student);
  await button(student,'Tham gia danh sách chờ').waitFor();
  await capture(student,'discovery');
  await button(student,'Tham gia danh sách chờ').click();
  await button(student,'Xác nhận đăng ký').click();
  await student.getByText('Theo dõi yêu cầu').click();
  await student.getByText(/Vị trí tham khảo/).first().waitFor();
  await button(owner,'Hủy đơn').first().click();
  await button(owner,'Xác nhận').click();
  const requested = student.getByRole('article').filter({hasText:new Date(date).toLocaleDateString('vi-VN')});
  await button(requested,'Chấp nhận').waitFor({timeout:22000});
  await capture(student,'mobile');
  await student.getByText(/^Thông báo \(/).click();
  await button(student,'Đánh dấu đã đọc').first().click();
  await student.locator('.wl-notices .wl-line').first().getByText('Đã đọc',{exact:true}).waitFor();
  await button(requested,'Chấp nhận').click();
  const link = requested.getByRole('link',{name:/Xem đơn BK-/}).first();
  const code = (await link.innerText()).split(' ').at(-1);
  await link.click();
  await student.getByText('Chi tiết đơn '+code).waitFor();
  const admin = await login('ADMIN');
  await admin.goto('/admin/waitlists');
  await admin.locator('#wl-status').selectOption('ACCEPTED');
  await admin.locator('#wl-search').fill(code);
  await admin.locator('#wl-room').selectOption('1');
  await admin.locator('#wl-date').fill(date);
  const filtered = admin.waitForResponse(r => r.url().includes('/admin/waitlists?') && r.url().includes(code));
  await button(admin,'Lọc').click();
  assert.equal((await (await filtered).json()).meta.total,1);
  await admin.getByText('Lịch sử xử lý').first().click();
  await admin.getByText(/Gửi đề nghị lúc/).first().waitFor();
  await capture(admin,'admin');
  await admin.setViewportSize({width:375,height:800});
  await capture(admin,'admin-mobile');
  await admin.setViewportSize({width:1366,height:860});
  await admin.goto('/admin/bookings');
  const row = admin.getByRole('row').filter({hasText:code});
  await button(row,'Duyệt').click();
  await row.getByText('CONFIRMED').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Browser NV02 OK',date);
} catch (error) {
  for (const ctx of browser.contexts()) {
    const page = ctx.pages()[0];
    console.log(page.url(),(await page.locator('body').innerText()).slice(-820));
  }
  throw error;
} finally { await browser.close(); }
