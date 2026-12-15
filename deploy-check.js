#!/usr/bin/env node
/**
 * Deploy gate: runs every database operation the app performs against the REAL
 * published rules, on the Firebase RTDB emulator, as owner / employee / signed-out.
 * A deploy must not go out if any path is refused.
 *
 *   node deploy-check.js
 *
 * Needs: java, and firebase-tools (set FIREBASE_BIN to its binary, else `npx firebase`).
 * The rules live in ./database.rules.json - keep that file identical to the
 * published rules in the Firebase console.
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PROJECT = 'demo-onosa';
const RETURN_OK_FOR_EMPLOYEE = process.env.EXPECT === 'v8' || process.env.EXPECT === 'v9';
const DB_PORT = process.env.EMU_PORT || '9000';
const AUTH_PORT = process.env.EMU_AUTH_PORT || '9099';
const FIREBASE = process.env.FIREBASE_BIN || 'npx';
const FIREBASE_ARGS = process.env.FIREBASE_BIN ? [] : ['-y', 'firebase-tools'];

function startEmulator() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onosa-rules-'));
  fs.copyFileSync(path.join(__dirname, process.env.RULES || 'database.rules.json'), path.join(dir, 'database.rules.json'));
  fs.writeFileSync(path.join(dir, 'firebase.json'), JSON.stringify({
    database: { rules: 'database.rules.json' },
    emulators: {
      database: { host: '127.0.0.1', port: Number(DB_PORT) },
      auth: { host: '127.0.0.1', port: Number(AUTH_PORT) },
      ui: { enabled: false },
    },
  }, null, 2));
  const proc = spawn(FIREBASE, [...FIREBASE_ARGS, 'emulators:start', '--only', 'database,auth', '--project', PROJECT, '--config', path.join(dir, 'firebase.json')], { stdio: 'ignore', detached: false });
  return { proc, dir };
}

async function waitUp(ms) {
  const end = Date.now() + (ms || 90000);
  while (Date.now() < end) {
    try {
      const a = await fetch(`http://127.0.0.1:${DB_PORT}/.json${NS}`);
      const b = await fetch(`http://127.0.0.1:${AUTH_PORT}/`);
      if (a.status || b.status) return true;
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 800));
  }
  return false;
}

// Permission matrix against the REAL published rules, on the RTDB emulator.
// Every case is an operation the app actually performs.
const PORT = process.env.EMU_PORT || '9000';
const BASE = 'http://127.0.0.1:' + PORT;
const NS = process.env.NS || '?ns=demo-onosa-default-rtdb';
// real signed tokens, minted by the Admin SDK in emulator mode
// tokens come from the Auth emulator, which the database emulator trusts
const AUTH = 'http://127.0.0.1:' + AUTH_PORT + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key';
async function idToken(email) {
  const res = await fetch(AUTH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'pass1234', returnSecureToken: true }) });
  const j = await res.json();
  if (!j.idToken) throw new Error('no token for ' + email + ': ' + JSON.stringify(j).slice(0, 200));
  return j.idToken;
}
let OWNER = null, EMP = null;
const NOBODY = null;

async function req(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  let q = NS;
  if (token === 'owner') headers.Authorization = 'Bearer owner';
  else if (token) q += (q ? '&' : '?') + 'auth=' + encodeURIComponent(token);
  const res = await fetch(`${BASE}/${path}.json${q}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch (e) {}
  return { ok: res.ok, status: res.status, body: json, raw: text.slice(0, 120) };
}

const rows = [];
async function kase(name, role, expected, fn) {
  const r = await fn();
  const actual = r.ok ? 'allow' : (/permission denied|Permission denied/i.test(r.raw) ? 'deny' : 'error:' + r.status + ' ' + r.raw);
  const verdict = (expected === 'allow' && r.ok) || (expected === 'deny' && !r.ok) ? 'PASS' : 'FAIL';
  rows.push({ name, role, expected, actual, verdict, detail: r.ok ? '' : r.raw });
}

async function runMatrix() {
  OWNER = await idToken('ehab_es90@yahoo.com');
  EMP = await idToken('sara@anotha.invalid');
  // the employee's uid comes from the auth emulator, so the role record is written for that uid
  const uidOf = (t) => { const c = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()); return c.sub || c.user_id || c.uid; };
  // seed as admin (the emulator treats the literal "owner" as full access)
  const adminTok = 'owner';
  await req('PUT', 'roles/' + uidOf(EMP), { role: 'employee', name: 'سارة', username: 'sara', email: 'sara@anotha.invalid' }, adminTok);
  await req('PUT', 'roles/' + uidOf(OWNER), { role: 'owner', name: 'إيهاب', username: 'ehab_es90', email: 'ehab_es90@yahoo.com' }, adminTok);
  for (const br of ['ladies', 'abaya']) {
    await req('PUT', `${br}/stock/p1`, 10, adminTok);
    await req('PUT', `${br}/sales/s1`, { desc: 'بيع', amount: 100, type: 'cash', dateStr: 'x' }, adminTok);
    await req('PUT', `${br}/custom/c1`, { name: 'صنف', price: 100 }, adminTok);
    await req('PUT', `${br}/orders/o1`, { name: 'زبونة', phone: '01000000000', items: [{ name: 'x', qty: 1 }], total: 100, status: 'pending' }, adminTok);
    await req('PUT', `${br}/txns/t1`, { desc: 'مصروف', amount: 10, type: 'expense', dateStr: 'x' }, adminTok);
    await req('PUT', `${br}/creds/k1`, { name: 'عميل', amount: 100, paid: 0 }, adminTok);
    await req('PUT', `${br}/obligs/o1`, { name: 'مورد', total: 100, remaining: 100 }, adminTok);
    await req('PUT', `${br}/stocklog/l1`, { prodId: 'p1', qty: 1 }, adminTok);
    await req('PUT', `${br}/custom/_meta`, { name: '_meta', labelCodes: { 'ONO-0001': { prodId: 'c1' } } }, adminTok);
  }
  await req('PUT', 'settings', { name: 'أنوثه', addr: 'ملوي', phone: '01000000000', wa: '0100' }, adminTok);

  const seedCheck = await req('GET', 'roles', undefined, adminTok);
  if(!seedCheck.ok) console.log('SEED FAILED: ' + seedCheck.raw);
  for (const br of ['ladies', 'abaya']) {
    // listeners
    for (const node of ['stock', 'sales', 'txns', 'creds', 'obligs', 'orders', 'custom', 'stocklog']) {
      await kase(`read ${br}/${node}`, 'owner', 'allow', () => req('GET', `${br}/${node}`, undefined, OWNER));
    }
    for (const node of ['stock', 'custom', 'creds']) {
      await kase(`read ${br}/${node}`, 'employee', 'allow', () => req('GET', `${br}/${node}`, undefined, EMP));
    }
    for (const node of ['sales', 'orders', 'txns', 'obligs', 'stocklog']) {
      await kase(`read ${br}/${node} (app does not ask for it as employee)`, 'employee', 'deny', () => req('GET', `${br}/${node}`, undefined, EMP));
    }
    await kase(`read ${br}/stock`, 'signed-out', 'deny', () => req('GET', `${br}/stock`, undefined, NOBODY));

    // writes the app makes
    await kase(`write ${br}/stock/p1 (adj/sale)`, 'owner', 'allow', () => req('PUT', `${br}/stock/p1`, 9, OWNER));
    await kase(`write ${br}/stock/p1 (adj/sale)`, 'employee', 'allow', () => req('PUT', `${br}/stock/p1`, 8, EMP));
    await kase(`push ${br}/sales (record sale)`, 'owner', 'allow', () => req('POST', `${br}/sales`, { desc: 'بيع', amount: 50, type: 'cash', dateStr: 'x' }, OWNER));
    await kase(`push ${br}/sales (record sale)`, 'employee', 'allow', () => req('POST', `${br}/sales`, { desc: 'بيع', amount: 50, type: 'cash', dateStr: 'x' }, EMP));
    // the scanner now records the payment method on a paid-now sale (type stays cash)
    const paidSale = (pay) => ({ desc: 'بيع فيزا — صنف', price: 850, qty: 1, amount: 850, type: 'cash', pay, method: pay, dateStr: 'x', client: '', note: 'QR L01', prodId: 'p1' });
    await kase(`sale with a payment method (pay+method)`, 'owner', 'allow', () => req('POST', `${br}/sales`, paidSale('visa'), OWNER));
    await kase(`sale with a payment method (pay+method)`, 'employee', 'allow', () => req('POST', `${br}/sales`, paidSale('instapay'), EMP));
    await kase(`sale with a payment method (pay+method)`, 'signed-out', 'deny', () => req('POST', `${br}/sales`, paidSale('wallet'), NOBODY));
    await kase(`delete ${br}/sales/s1 (🗑 on a sale)`, 'employee', 'deny', () => req('DELETE', `${br}/sales/s1`, undefined, EMP));
    await kase(`push ${br}/orders (customer at the shop)`, 'signed-out', 'allow', () => req('PUT', `${br}/orders/order-` + Date.now(), { name: 'زبونة', phone: '01000000000', items: [{ name: 'x', qty: 1 }], total: 100, status: 'pending' }, NOBODY));
    await kase(`update ${br}/orders/o1 status`, 'owner', 'allow', () => req('PATCH', `${br}/orders/o1`, { status: 'shipped' }, OWNER));
    await kase(`delete ${br}/orders/o1 (🗑)`, 'owner', 'allow', () => req('DELETE', `${br}/orders/o1`, undefined, OWNER));
    await kase(`push ${br}/custom (new product)`, 'owner', 'allow', () => req('POST', `${br}/custom`, { name: 'صنف جديد', price: 10 }, OWNER));
    await kase(`push ${br}/custom (new product)`, 'employee', 'allow', () => req('POST', `${br}/custom`, { name: 'صنف جديد', price: 10 }, EMP));
    await kase(`merge ${br}/custom/_meta labelCodes (bind a label)`, 'owner', 'allow', () => req('PATCH', `${br}/custom/_meta`, { name: '_meta', 'labelCodes/ONO-0019': { prodId: 'c1', name: 'صنف' } }, OWNER));
    await kase(`merge ${br}/custom/_meta labelCodes (bind a label)`, 'employee', 'allow', () => req('PATCH', `${br}/custom/_meta`, { name: '_meta', 'labelCodes/ONO-0020': { prodId: 'c1', name: 'صنف' } }, EMP));
    await kase(`update ${br}/custom/c1 (edit product)`, 'employee', 'allow', () => req('PATCH', `${br}/custom/c1`, { code: 'ONO-0021' }, EMP));
    await kase(`delete ${br}/custom/c1 (🗑 on a product)`, 'employee', 'deny', () => req('DELETE', `${br}/custom/c1`, undefined, EMP));
    await kase(`employee writes a stocklog line (push)`, 'employee', RETURN_OK_FOR_EMPLOYEE ? 'allow' : 'deny', () => req('POST', `${br}/stocklog`, { prodId: 'p1', qty: -1, mode: 'manual' }, EMP));
    await kase(`return: one atomic update stock+stocklog+txns`, 'owner', 'allow', () => req('PATCH', '', { [`${br}/stock/p1`]: 7, [`${br}/stocklog/l2`]: { prodId: 'p1', qty: -1 }, [`${br}/txns/t2`]: { desc: 'مرتجع', amount: 10, type: 'expense', dateStr: 'x' } }, OWNER));
    await kase(`return: one atomic update stock+stocklog+txns`, 'employee', 'deny', () => req('PATCH', '', { [`${br}/stock/p1`]: 6, [`${br}/stocklog/l3`]: { prodId: 'p1', qty: -1 }, [`${br}/txns/t3`]: { desc: 'مرتجع', amount: 10, type: 'expense', dateStr: 'x' } }, EMP));
    await kase(`record txn / obligation (accounts page)`, 'owner', 'allow', () => req('POST', `${br}/txns`, { desc: 'دخل', amount: 5, type: 'income', dateStr: 'x' }, OWNER));
    const retTxn = { ts: 1, dateStr: 'x', desc: 'مرتجع بضاعة — صنف', amount: 10, type: 'expense', kind: 'return' };
    const empRet = RETURN_OK_FOR_EMPLOYEE ? 'allow' : 'deny';
    await kase(`employee records a return txn (kind=return)`, 'employee', empRet, () => req('PUT', `${br}/txns/ret1-${Date.now()}`, retTxn, EMP));
    await kase(`employee records a plain expense txn`, 'employee', 'deny', () => req('PUT', `${br}/txns/exp1-${Date.now()}`, { ts: 1, dateStr: 'x', desc: 'مصروف', amount: 5, type: 'expense' }, EMP));
    await kase(`employee edits an existing txn`, 'employee', 'deny', () => req('PATCH', `${br}/txns/t1`, { amount: 99 }, EMP));
    await kase(`employee deletes a txn`, 'employee', 'deny', () => req('DELETE', `${br}/txns/t1`, undefined, EMP));
    await kase(`owner records a return txn`, 'owner', 'allow', () => req('PUT', `${br}/txns/ret2-${Date.now()}`, retTxn, OWNER));
    await kase(`signed-out writes a txn`, 'signed-out', 'deny', () => req('PUT', `${br}/txns/x1`, retTxn, NOBODY));
    await kase(`employee writes a stocklog line (return)`, 'employee', empRet, () => req('PUT', `${br}/stocklog/lg1-${Date.now()}`, { prodId: 'p1', qty: -1, reason: 'مرتجع بضاعة' }, EMP));
    await kase(`employee edits a stocklog line`, 'employee', 'deny', () => req('PATCH', `${br}/stocklog/l1`, { qty: 5 }, EMP));
    await kase(`employee deletes a stocklog line`, 'employee', 'deny', () => req('DELETE', `${br}/stocklog/l1`, undefined, EMP));
    await kase(`bind a label to a product (merge)`, 'owner', 'allow', () => req('PATCH', `${br}/custom/_meta`, { name: '_meta', 'labelCodes/ONO-0500': { prodId: 'c1', name: 'صنف' } }, OWNER));
    await kase(`unbind a label (merge null)`, 'owner', 'allow', () => req('PATCH', `${br}/custom/_meta`, { name: '_meta', 'labelCodes/ONO-0500': null }, OWNER));
    await kase(`rebind: release one, bind another in one merge`, 'owner', 'allow', () => req('PATCH', `${br}/custom/_meta`, { name: '_meta', 'labelCodes/ONO-0501': null, 'labelCodes/ONO-0502': { prodId: 'c1', name: 'صنف' } }, OWNER));
    await kase(`employee binds a label`, 'employee', 'allow', () => req('PATCH', `${br}/custom/_meta`, { name: '_meta', 'labelCodes/ONO-0503': { prodId: 'c1', name: 'صنف' } }, EMP));
    await kase(`employee unbinds a label`, 'employee', 'allow', () => req('PATCH', `${br}/custom/_meta`, { name: '_meta', 'labelCodes/ONO-0503': null }, EMP));
    await kase(`a merge that omits name still passes once name exists`, 'owner', 'allow', () => req('PATCH', `${br}/custom/_meta`, { 'labelCodes/ONO-0504': { prodId: 'c1' } }, OWNER));
    await kase(`employee: one atomic return (stock+stocklog+txns)`, 'employee', empRet, () => req('PATCH', '', { [`${br}/stock/p1`]: 5, [`${br}/stocklog/lz${Date.now()}`]: { prodId: 'p1', qty: -1, reason: 'مرتجع بضاعة' }, [`${br}/txns/tz${Date.now()}`]: retTxn }, EMP));
  }
  await kase('write settings (save shop info)', 'owner', 'allow', () => req('PUT', 'settings', { name: 'أنوثه', addr: 'ملوي', phone: '01000000000', wa: '0100' }, OWNER));

  // the public piece page: only the public mirror is readable without a login
  if (process.env.EXPECT === 'v9') {
    await req('PUT', 'public/C001-L', { n: 'قطعة', p: 850, sz: 'L', s: 'M, L', c: 'أسود', ok: true }, adminTok);
    await kase('customer (signed out) reads public/<piece>', 'signed-out', 'allow', () => req('GET', 'public/C001-L', undefined, NOBODY));
    for (const node of ['custom', 'stock', 'sales', 'orders', 'txns', 'creds', 'obligs', 'stocklog', 'roles', 'settings']) {
      await kase(`customer (signed out) reads ${node}`, 'signed-out', 'deny', () => req('GET', node, undefined, NOBODY));
    }
    await kase('customer (signed out) writes public/<piece>', 'signed-out', 'deny', () => req('PUT', `public/X-${Date.now()}`, { n: 'x', p: 1 }, NOBODY));
    await kase('employee writes public/<piece>', 'employee', 'allow', () => req('PUT', `public/E1-${Date.now()}`, { n: 'x', p: 1 }, EMP));
    await kase('owner writes public/<piece>', 'owner', 'allow', () => req('PUT', `public/O1-${Date.now()}`, { n: 'x', p: 1 }, OWNER));
  }
  await kase('read roles/<own uid>', 'employee', 'allow', () => req('GET', 'roles/' + uidOf(EMP), undefined, EMP));
  await kase('read roles/<owner uid> (someone else)', 'employee', 'deny', () => req('GET', 'roles/' + uidOf(OWNER), undefined, EMP));
  await kase('write roles (staff screen)', 'owner', 'allow', () => req('PUT', 'roles/uid-x', { role: 'employee', name: 'x' }, OWNER));

  const bad = rows.filter((r) => r.verdict === 'FAIL');
  console.log('=== matrix: ' + rows.length + ' cases, ' + bad.length + ' FAIL');
  for (const r of rows) console.log((r.verdict === 'PASS' ? '  ok   ' : '  FAIL ') + r.name + ' [' + r.role + '] expected ' + r.expected + ' got ' + r.actual + (r.detail ? '  ' + r.detail : ''));
  fs.writeFileSync(path.join(os.tmpdir(), 'onosa-matrix.json'), JSON.stringify(rows, null, 1));
  return bad.length ? 1 : 0;
}

(async () => {
  if (!fs.existsSync(path.join(__dirname, 'database.rules.json'))) {
    console.error('deploy-check: database.rules.json is missing - the rules the app is tested against must be in the repo');
    process.exit(2);
  }
  const { proc, dir } = startEmulator();
  const ok = await waitUp();
  if (!ok) { console.error('deploy-check: emulator did not come up'); try { proc.kill() } catch (e) {} process.exit(2); }
  let code = 1;
  try {
    code = await runMatrix();
  } finally {
    try { proc.kill('SIGTERM') } catch (e) {}
    try { spawnSync('pkill', ['-f', 'firebase.*emulators:start']) } catch (e) {}
  }
  process.exit(code);
})();
