/* أنوثه — الأدوار والصلاحيات (مالك / موظف) */
// ══════════════════════════════════════════
//  ROLES & PERMISSIONS
// ══════════════════════════════════════════
// نطاق محجوز (RFC 2606): مستحيل حد يشتريه أو يستقبل عليه إيميل، فمفيش استرجاع كلمة سر لغريب
const STAFF_DOMAIN = '@anotha.invalid';
const EMPLOYEE_PAGES = ['pg-sales','pg-stock'];
let ROLE = { role:'owner', name:'', uid:'', username:'' };
let newRole = 'employee';

const APP_VER = 'v75';
const escH = v => String(v==null?'':v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let LOGIN_PICK = 'owner';
function showVer(){
  const v = el('ver'); if(v) v.textContent = APP_VER;
}
function pickLoginRole(r){
  LOGIN_PICK = r;
  const o = el('lr-owner'), e = el('lr-employee'), l = el('le-lbl'), f = el('le');
  if(o) o.className = 'lr-btn' + (r==='owner'?' sel':'');
  if(e) e.className = 'lr-btn' + (r==='employee'?' sel':'');
  if(l) l.textContent = r==='owner' ? '📧 إيميل مالك' : '👤 اسم الدخول';
  if(f) f.placeholder = r==='owner' ? 'name@example.com' : 'ahmed';
}
function roleEmail(u){
  u = (u||'').trim().toLowerCase();
  if(!u) return '';
  return u.indexOf('@') > -1 ? u : u.replace(/\s+/g,'') + STAFF_DOMAIN;
}
/* إيميل المالك الوحيد اللي بياخد صلاحية من غير سجل: إيميل صاحب المحل.
   الاتنين القدام (ahmed@ و mohamed@) اتشالوا — بقوا أسماء دخول عادية بسجل زي أي حساب. */
const OWNER_EMAILS = ['ehab_es90@yahoo.com'];
const isOwnerEmail = e => OWNER_EMAILS.indexOf(String(e||'').trim().toLowerCase()) > -1;
// إيميل مالك وسجله لسه مكتوب موظف: بنصلّح سجله لوحده أول ما يفتح التطبيق
function healOwnerRecord(uid, cur){
  try{
    if(!uid) return;
    if(cur && cur.role === 'owner') return;
    const r = db.ref('roles/'+uid+'/role').set('owner');
    if(r && r.catch) r.catch(function(){});
  }catch(e){}
}
// حساب مالوش سجل صلاحية: بيوقف عند شاشة «مش مسموح»، مش بيدخل كمالك
const blockedRole = u => ({ role:'blocked', name:((u&&u.email)||'').split('@')[0], username:'', uid:(u&&u.uid)||'' });
async function loadRole(u){
  const own = {
    role:'owner', name:((u&&u.email)||'').split('@')[0], username:((u&&u.email)||'').split('@')[0],
    uid:(u&&u.uid)||'', roleError:'blocked'
  };
  const email = (u.email||'').toLowerCase();
  if(!window._db || !u) return isOwnerEmail(email) ? own : blockedRole(u);

  // 1) this account's own record
  let mine = null, mineErr = null;
  try{ mine = (await db.ref('roles/'+u.uid).once('value')).val() }
  catch(e){ mineErr = e }
  if(mine && mine.role){
    // إيميلات الملاك بتاخد صلاحية كاملة مهما كان سجلها في الداتابيز (حتى لو مكتوب موظف)
    if(isOwnerEmail(email)){
      if(mine.role !== 'owner') healOwnerRecord(u.uid, mine);
      return { role:'owner', name:mine.name||'', username:mine.username||'', uid:u.uid };
    }
    const role = mine.role==='owner' ? 'owner' : 'employee';
    if(role==='employee' && mine.disabled === true) return { role:'disabled', name:mine.name||'', username:mine.username||'', uid:u.uid };
    return { role: role, name:mine.name||'', username:mine.username||'', uid:u.uid };
  }

  // 2) whole node: adopt by email, bootstrap, or refuse
  let all = null, allErr = null;
  try{ all = (await db.ref('roles').once('value')).val() || {} }
  catch(e){ allErr = e }

  if(allErr){
    // مش قادرين نقرا الصلاحيات: المالك بس هو اللي بيدخل، وأي حساب تاني بيوقف
    console.warn('ROLE unreadable:', (mineErr||allErr) && (mineErr||allErr).code);
    return isOwnerEmail(email) ? own : blockedRole(u);
  }
  const keys = Object.keys(all);
  if(keys.length === 0){
    // مفيش أي صلاحيات مسجلة: المالك بس بيدخل وبنسجّل صلاحيته
    if(!isOwnerEmail(email)) return blockedRole(u);
    const base = (u.email||'').split('@')[0];
    const rec = { name:base, username:base, role:'owner', email:u.email, created:Date.now() };
    try{ await db.ref('roles/'+u.uid).set(rec) }catch(e){ console.warn('ROLE write blocked:', e && e.code) }
    return { role:'owner', name:base, username:base, uid:u.uid };
  }
  // adopt an existing record that carries this email
  const matchKey = keys.find(k => (all[k] && (all[k].email||'').toLowerCase()) === email);
  if(matchKey){
    const rec = Object.assign({}, all[matchKey]);
    try{ await db.ref('roles/'+u.uid).set(rec) }catch(e){ console.warn('ROLE adopt write blocked:', e && e.code) }
    if(isOwnerEmail(email)){
      if(rec.role !== 'owner') healOwnerRecord(u.uid, rec);
      return { role:'owner', name:rec.name||'', username:rec.username||'', uid:u.uid };
    }
    return { role: rec.role==='owner'?'owner':'employee', name:rec.name||'', username:rec.username||'', uid:u.uid };
  }
  // the shop owner's email always gets owner
  if(OWNER_EMAILS.indexOf(email) > -1){
    const base = (u.email||'').split('@')[0];
    const rec = { name:base, username:base, role:'owner', email:u.email, created:Date.now() };
    try{ await db.ref('roles/'+u.uid).set(rec) }catch(e){ console.warn('ROLE owner write blocked:', e && e.code) }
    return { role:'owner', name:base, username:base, uid:u.uid };
  }
  // مفيش سجل للحساب ده ومفيش إيميل مطابق: الحساب مش متسجل في التطبيق
  console.warn('ROLE: no record for', email);
  return blockedRole(u);
}
function applyRole(){
  const owner = ROLE.role === 'owner';
  document.querySelectorAll('[data-owner-only]').forEach(n => { n.style.display = owner ? '' : 'none' });
  const hide = ['nb-dash','nb-acc','nb-orders','nb-set','nb-month'];
  hide.forEach(id => { const b = el(id); if(b) b.style.display = owner ? '' : 'none' });
  const tag = el('role-tag');
  if(tag){ tag.style.display=''; tag.textContent = owner ? '👑 مالك' : '👤 موظف'; tag.className = 'schip ' + (owner?'schip-o':'schip-e'); }
  const who = el('role-name'); if(who) who.textContent = ROLE.name || '';
  if(ROLE.roleError){
    const ss = el('sync-status');
    if(ss) ss.innerHTML = '<div class="sync-bar err">⚠️ صلاحيات الحسابات مش مفتوحة في قاعدة البيانات — دخلت كمالك. لازم نفتح صلاحية roles.</div>';
  }
}
function setNewRole(r){
  newRole = r;
  const e = el('nf-employee'), o = el('nf-owner');
  if(e) e.className = 'to2 tcash' + (r==='employee'?' sel':'');
  if(o) o.className = 'to2 tcred' + (r==='owner'?' sel':'');
}
async function createUserAccount(email, pass){
  const name = 'acct' + Date.now();
  const sec = firebase.initializeApp(firebaseConfig, name);
  emuWire(sec);
  try{
    await sec.auth().setPersistence(firebase.auth.Auth.Persistence.NONE);
    const cred = await sec.auth().createUserWithEmailAndPassword(email, pass);
    const uid = cred.user.uid;
    try{ await sec.auth().signOut() }catch(e){}
    return uid;
  } finally {
    try{ await sec.delete() }catch(e){}
  }
}
async function addStaff(){
  if(ROLE.role !== 'owner'){ toast('الصفحة دي للمالك بس','r'); return }
  const name = (el('nf-name').value||'').trim();
  const user = (el('nf-user').value||'').trim().toLowerCase();
  const pass = el('nf-pass').value||'';
  if(!name){ toast('اكتب اسم الموظف','r'); return }
  if(!/^[a-z0-9._-]{3,20}$/.test(user)){ toast('اسم الدخول حروف إنجليزي أو أرقام، من ٣ لـ ٢٠','r'); return }
  if(pass.length < 8){ toast('كلمة السر لازم ٨ حروف على الأقل','r'); return }
  const b = el('nf-btn'); b.disabled = true; const old = b.textContent; b.textContent = '...';
  try{
    const email = roleEmail(user);
    const uid = await createUserAccount(email, pass);
    await db.ref('roles/'+uid).set({ name:name, username:user, role:newRole, email:email, created:Date.now() });
    const box = el('newacct');
    if(box){
      box.innerHTML = `<div class="newacct"><div class="na-t">✅ الحساب اتعمل — سجّل البيانات دي دلوقتي</div>
        <div class="na-r"><span>الاسم</span><b>${name}</b></div>
        <div class="na-r"><span>اسم الدخول</span><b>${user}</b></div>
        <div class="na-r"><span>كلمة السر</span><b>${pass}</b></div>
        <div class="na-r"><span>الصلاحية</span><b>${newRole==='owner'?'مالك':'موظف'}</b></div>
        <div class="na-h">كلمة السر مش هتظهر تاني — صوّرها أو اكتبها وسلّمها للموظف.</div></div>`;
    }
    toast('✅ تم إنشاء حساب ' + name);
    el('nf-name').value=''; el('nf-user').value=''; el('nf-pass').value='';
    renderStaff();
  }catch(e){
    const c = (e && e.code) || '';
    if(/email-already-in-use/.test(c)) toast('اسم الدخول ده مستخدم — اختار غيره','r');
    else if(/weak-password/.test(c)) toast('كلمة السر ضعيفة — ٨ حروف على الأقل','r');
    else if(/operation-not-allowed/.test(c)) toast('تسجيل الدخول بالإيميل مقفول في المشروع','r');
    else toast('مش قادر أنشئ الحساب ('+c+')','r');
  }finally{ b.disabled=false; b.textContent = old; }
}
const BULK_SPEC = (function(){
  const ar = '٠١٢٣٤٥٦٧٨٩';
  const num = n => String(n).split('').map(d => ar[+d]).join('');
  // الزرار ده بيعمل موظفين بس — المالك بيتعمل واحد واحد من «إضافة حساب»
  const list = [
    {name:'إيهاب', username:'ehab',    role:'owner'},
    {name:'أحمد',  username:'ahmed',   role:'owner'},
    {name:'محمد',  username:'mohamed', role:'owner'}
  ];
  for(let i=1;i<=10;i++) list.push({name:'موظف ' + num(i), username:'emp'+i, role:'employee'});
  return list;
})();

/* بنعمل حساب باسم دخول فاضي: لو الاسم محجوز في Auth بنجرب ahmed-2 و ahmed-3 ...
   اسم الدخول هو اللي الناس بتكتبه، فلازم يشتغل من أول مرة. */
const sleepMs = ms => new Promise(r => setTimeout(r, ms));
/* في نسخة الاختبار بس: أي تطبيق ثانوي لازم يتوجّه للإيمولاتور، وإلا الحسابات
   بتتعمل في مشروع فايربيز الحقيقي. في النسخة المنشورة الدالة دي مش بتعمل حاجة. */
function emuWire(app){
  try{
    if(window.EMU_BUILD && app && app.auth){
      app.auth().useEmulator('http://127.0.0.1:9099');
      if(app.database) app.database().useEmulator('127.0.0.1', 9000);
    }
  }catch(e){}
}
/* بنعمل حساب باسم دخول فاضي، ونتأكد إن الدخول بيه بيفتح فعلاً قبل ما ندّي البيانات لحد.
   - الاسم المحجوز: نجرب اللي بعده (ahmed-2، ahmed-3 ...)
   - ضغط السرعة من فايربيز: نستنى ونجرب تاني
   - أي فشل في التحقق من الدخول: الحساب مايتسلّموش، بنرمي خطأ صريح */
async function createFreeAccount(sec, base, pass){
  emuWire(sec);
  const clean = String(base||'x').toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,16) || 'user';
  for(let i=1;i<=9;i++){
    const user = (i===1 ? clean : (clean+'-'+i));
    for(let attempt=1; attempt<=4; attempt++){
      try{
        const cred = await sec.auth().createUserWithEmailAndPassword(roleEmail(user), pass);
        const uid = cred.user.uid;
        try{ await sec.auth().signOut() }catch(e){}
        /* التحقق: ندخل بالبيانات الجديدة مرة واحدة ونتأكد إنها بتفتح، وبعدين نخرج */
        let okLogin = false;
        try{
          const back = await sec.auth().signInWithEmailAndPassword(roleEmail(user), pass);
          okLogin = !!(back && back.user && back.user.uid);
        }catch(e){ okLogin = false }
        try{ await sec.auth().signOut() }catch(e){}
        if(!okLogin){ const err = new Error('verify-failed'); err.code='verify-failed'; throw err }
        return { uid:uid, username:user, pass:pass, verified:true };
      }catch(e){
        const c = (e && e.code) || '';
        if(/email-already-in-use/.test(c)) break;                 /* الاسم محجوز — اللي بعده */
        if(/too-many-requests/.test(c) && attempt < 4){ await sleepMs(1200 * attempt); continue }
        throw e;
      }
    }
  }
  const err = new Error('no-free-name'); err.code = 'no-free-name'; throw err;
}
function copyText(txt, okMsg){
  const done = () => toast(okMsg || '✅ اتنسخ','g');
  const fallback = () => {
    try{
      const ta = document.createElement('textarea');
      ta.value = txt; ta.style.position='fixed'; ta.style.top='0'; ta.style.opacity='0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      document.execCommand('copy'); ta.remove(); done();
    }catch(e){ toast('مش قادر أنسخ — صوّر الشاشة','r') }
  };
  try{
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(txt).then(done).catch(fallback); return;
    }
  }catch(e){}
  fallback();
}
function copyBulkList(){
  const made = window.__bulkMade || [];
  if(!made.length){ toast('مفيش حسابات جديدة تتنسخ','r'); return }
  const txt = 'حسابات أنوثه\n\n' + made.map(m =>
    (m.role==='owner'?'مالك':'موظف') + ' — ' + m.name + '\nاسم الدخول: ' + m.username + '\nكلمة السر: ' + m.pass
  ).join('\n\n');
  copyText(txt, '✅ اتنسخ كله — الصقه في واتساب');
}
function stashGet(u){
  try{ const m = JSON.parse(localStorage.getItem('roles_stash')||'{}'); return m[String(u||'').toLowerCase()] || null }catch(e){ return null }
}
function genPass(){
  const A = 'abcdefghjkmnpqrstuvwxyz', B = 'ABCDEFGHJKLMNPQRSTUVWXYZ', N = '23456789', S = '!@#$%';
  const all = A+B+N+S, out = [];
  const rnd = n => { const b = new Uint8Array(1); crypto.getRandomValues(b); return b[0] % n };
  out.push(A[rnd(A.length)], B[rnd(B.length)], N[rnd(N.length)], S[rnd(S.length)]);
  for(let i=0;i<8;i++) out.push(all[rnd(all.length)]);
  for(let i=out.length-1;i>0;i--){ const j = rnd(i+1); const t = out[i]; out[i] = out[j]; out[j] = t }
  return out.join('');
}

async function bulkCreate(){
  if(ROLE.role !== 'owner'){ toast('الصفحة دي للمالك بس','r'); return }
  const btn = el('bulk-btn'), prog = el('bulk-prog'), out = el('bulk-out');
  const owners = BULK_SPEC.filter(p=>p.role==='owner').length, emps = BULK_SPEC.length - owners;
  if(!confirm('هيتعمل ' + BULK_SPEC.length + ' حساب جديد: ' + owners + ' مالك و ' + emps + ' موظف.\n\nكل واحد باسم دخول وكلمة سر جديدين، وهتظهر مرة واحدة هنا.\nلو اسم الدخول محجوز من قبل، هيتاخد الاسم اللي بعده (ahmed-2 مثلًا) — فاسم الدخول اللي في القايمة هو اللي بيدخل بيه.\n\nنكمّل؟')) return;
  btn.disabled = true; const label = btn.textContent; btn.textContent = '...';
  out.innerHTML = ''; window.__bulkMade = [];
  const made = [], skipped = [], orphan = [];
  const name = 'bulk' + Date.now();
  let sec = null;
  try{
    sec = firebase.initializeApp(firebaseConfig, name);
    await sec.auth().setPersistence(firebase.auth.Auth.Persistence.NONE);
    for(let i=0;i<BULK_SPEC.length;i++){
      const p = BULK_SPEC[i];
      if(prog) prog.textContent = '⏳ ' + (i+1) + ' / ' + BULK_SPEC.length + ' — ' + p.name + ' (' + p.username + ')';
      const pass = genPass();
      let acct = null;
      try{
        acct = await createFreeAccount(sec, p.username, pass);
      }catch(e){
        const c = (e && (e.code||e.message)) || 'خطأ';
        skipped.push({ name:p.name, username:p.username, why: /no-free-name/.test(c) ? 'كل الأسماء القريبة محجوزة' : (/operation-not-allowed/.test(c) ? 'تسجيل الإيميل مقفول في المشروع' : (/too-many-requests/.test(c) ? 'فايربيز رفض السرعة — جرّب تاني بعد دقيقة' : (/verify-failed/.test(c) ? 'الحساب اتعمل بس الدخول بيه مش شغال — اتساب' : c))) });
        try{ await sec.auth().signOut() }catch(e2){}
        continue;
      }
      try{
        await db.ref('roles/'+acct.uid).set({ name:p.name, username:acct.username, role:p.role, email:roleEmail(acct.username), created:Date.now() });
        made.push({ name:p.name, username:acct.username, pass:acct.pass, role:p.role });
      }catch(e){
        orphan.push({ name:p.name, username:acct.username, uid:acct.uid, why:((e&&e.code)||'خطأ') });
      }
      await sleepMs(220);
    }
  }catch(e){
    if(prog) prog.textContent = '❌ مش قادر أبدأ: ' + ((e&&e.code)||e);
  }finally{
    try{ if(sec) await sec.delete() }catch(e){}
    btn.disabled = false; btn.textContent = label;
  }
  window.__bulkMade = made;
  if(prog) prog.textContent = '✅ اتعمل ' + made.length + ' حساب · اتخطى ' + skipped.length + (orphan.length ? ' · ناقص صلاحية ' + orphan.length : '');
  if(out){
    const rows = made.map(m => '<div class="na-r"><span>' + (m.role==='owner'?'👑':'👤') + ' ' + escH(m.name) + '</span><b>' + escH(m.username) + ' / ' + m.pass + '</b></div>').join('');
    const skipRows = skipped.map(s2 => '<div class="na-r"><span>' + escH(s2.name) + ' (' + escH(s2.username) + ')</span><b style="font-family:inherit">' + escH(s2.why) + '</b></div>').join('');
    const orphanRows = orphan.map(o => '<div class="na-r"><span>' + escH(o.name) + ' (' + escH(o.username) + ')</span><b style="font-family:inherit">' + escH(o.why) + ' — ' + escH(o.uid) + '</b></div>').join('');
    out.innerHTML = '<div class="newacct"><div class="na-t">✅ الحسابات اللي اتعملت — دي المرة الوحيدة اللي بتظهر فيها</div>' + (rows||'<div class="na-r">مفيش</div>') +
      (skipped.length ? '<div class="na-t" style="margin-top:.6rem">⏭️ اللي اتخطى</div>' + skipRows : '') +
      (orphan.length ? '<div class="na-t" style="margin-top:.6rem">⚠️ حساب اتعمل بس صلاحيته مش اتسجلت — قولهولي</div>' + orphanRows : '') +
      '<div class="na-h">كلمات السر دي مش محفوظة في أي مكان — لو قفلت الصفحة مش هتظهر تاني. انسخها أو صوّر الشاشة دلوقتي.</div>' +
      (made.length ? '<button class="btn btn-gold" style="margin-top:.6rem" onclick="copyBulkList()">📋 نسخ الكل</button>' : '') + '</div>';
  }
  renderStaff();
}

async function editStaffName(uid, cur){
  if(ROLE.role!=='owner') return;
  const v = prompt('الاسم الجديد', cur || '');
  if(v === null) return;
  const name = v.trim();
  if(!name){ toast('الاسم فاضي','r'); return }
  try{ await db.ref('roles/'+uid+'/name').set(name); toast('✅ اتغير الاسم'); renderStaff() }
  catch(e){ toast('مش قادر أعدّل ('+((e&&e.code)||'')+')','r') }
}
async function toggleStaff(uid, disabled, name){
  if(ROLE.role!=='owner') return;
  if(disabled && !confirm('إيقاف حساب ' + name + '؟ مش هيقدر يدخل التطبيق.')) return;
  try{
    await db.ref('roles/'+uid+'/disabled').set(disabled ? true : null);
    if(disabled) await db.ref('roles/'+uid+'/disabledAt').set(Date.now());
    toast(disabled ? '⏸️ الحساب اتوقف' : '▶️ الحساب رجع شغال');
    renderStaff();
  }catch(e){ toast('مش قادر ('+((e&&e.code)||'')+')','r') }
}
async function replaceStaffLogin(uid, oldUser, name, role){
  if(ROLE.role!=='owner') return;
  if(!confirm('كلمة سر جديدة لـ ' + name + '؟\n\nمش بنقدر نغيّر كلمة سر حساب موجود من المتصفح، فبنعمله دخول جديد بنفس الصلاحية وبنوقف القديم.\nاسم الدخول الجديد هيتولد لوحده لو القديم محجوز (ahmed-2 مثلًا).')) return;
  const pass = genPass();
  const secName = 'rep' + Date.now();
  let sec = null, acct = null;
  try{
    sec = firebase.initializeApp(firebaseConfig, secName);
    await sec.auth().setPersistence(firebase.auth.Auth.Persistence.NONE);
    acct = await createFreeAccount(sec, oldUser || 'user', pass);
  }catch(e){
    const c = (e && (e.code||e.message)) || '';
    toast(/no-free-name/.test(c) ? 'كل الأسماء القريبة محجوزة — جرّب اسم تاني' : ('مش قادر أعمل دخول جديد ('+c+')'),'r');
    return;
  }finally{ try{ if(sec) await sec.delete() }catch(e){} }
  try{
    await db.ref('roles/'+acct.uid).set({ name:name, username:acct.username, role:role, email:roleEmail(acct.username), created:Date.now(), replaced:oldUser||'' });
    await db.ref('roles/'+uid).update({ disabled:true, disabledAt:Date.now(), replacedBy:acct.username });
  }catch(e){ toast('اتعمل الدخول بس الصلاحية مش اتسجلت ('+((e&&e.code)||'')+')','r') }
  const box = el('newacct');
  if(box){
    box.innerHTML = '<div class="newacct"><div class="na-t">✅ دخول جديد لـ ' + escH(name) + ' — دي المرة الوحيدة اللي بتظهر فيها</div>' +
      '<div class="na-r"><span>اسم الدخول</span><b>' + escH(acct.username) + '</b></div>' +
      '<div class="na-r"><span>كلمة السر</span><b>' + acct.pass + '</b></div>' +
      '<div class="na-r"><span>الصلاحية</span><b>' + (role==='owner'?'مالك':'موظف') + '</b></div>' +
      '<div class="na-h">الدخول القديم (' + escH(oldUser||'') + ') اتوقف. سلّم البيانات دي للموظف.</div>' +
      '<button class="btn btn-out" style="margin-top:.5rem" id="rep-copy">📋 نسخ</button></div>';
    const cb = el('rep-copy');
    if(cb) cb.onclick = function(){ copyText('اسم الدخول: ' + acct.username + '\nكلمة السر: ' + acct.pass, '✅ اتنسخ') };
  }
  renderStaff();
}

function myUid(){
  try{
    const u = (window.firebase && firebase.auth) ? firebase.auth().currentUser : null;
    return (u && u.uid) || (ROLE && ROLE.uid) || '';
  }catch(e){ return (ROLE && ROLE.uid) || '' }
}
function myEmail(){
  try{
    const u = (window.firebase && firebase.auth) ? firebase.auth().currentUser : null;
    return (u && u.email) || '';
  }catch(e){ return '' }
}
function showUid(){
  const f = el('uid-val'); if(!f) return;
  const uid = myUid();
  f.value = uid || 'مش مسجل دخول';
  f.dataset.uid = uid || '';
  const who = el('uid-who');
  if(who){
    const em = myEmail();
    who.textContent = em ? ('الحساب الحالي: ' + em + (isOwnerEmail(em) ? ' ✅' : ' ⚠️ مش إيميل المالك')) : '';
  }
}
function copyUid(){
  const f = el('uid-val');
  const uid = (f && f.dataset && f.dataset.uid) || myUid();
  if(!uid){ toast('مش قادر أقرا الرقم','r'); return }
  const done = () => toast('✅ اتنسخ — ابعته في الشات','g');
  const fallback = () => {
    try{
      if(!f) throw new Error('no field');
      f.removeAttribute('readonly'); f.focus(); f.select();
      const ok = document.execCommand && document.execCommand('copy');
      f.setAttribute('readonly','');
      ok ? done() : toast('انسخه بإيدك من الخانة','r');
    }catch(e){ toast('انسخه بإيدك من الخانة','r') }
  };
  if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(uid).then(done).catch(fallback);
  else fallback();
}
async function roleDiag(){
  // بيقول بالظبط الجلسة دي إيه، عشان لو الصلاحية رفضت نعرف السبب
  let email='', claim='؟', read='؟', mine='؟', uid='';
  try{ const u=firebase.auth().currentUser; email=(u&&u.email)||''; uid=(u&&u.uid)||'' }catch(e){}
  try{ const t=await firebase.auth().currentUser.getIdTokenResult(); claim = (t && t.claims && t.claims.email) ? 'أيوه' : 'لأ' }catch(e){ claim='؟' }
  try{ const s=await db.ref('roles').once('value'); read = s.val() ? 'مفتوحة' : 'فاضية' }catch(e){ read='مرفوضة' }
  if(uid){
    try{ const s=await db.ref('roles/'+uid).once('value'); const v=s.val(); mine = v ? String(v.role||'؟') : 'مفيش' }catch(e){ mine='مرفوض' }
  }
  return 'الحساب: '+(email||'؟')+(isOwnerEmail(email)?' (إيميل المالك)':' (مش إيميل المالك)')
    + '\nإيميل في التوكن: '+claim
    + '\nقراءة قائمة الصلاحيات: '+read
    + '\nسجل صلاحيتك: '+mine;
}
async function wipeRoles(){
  if(!ROLE || ROLE.role !== 'owner'){ toast('مش مسموح','r'); return }
  if(!confirm('هتمسح كل الحسابات من قايمة الصلاحيات.\n\nيعني إيه بالظبط: أي حد داخل دلوقتي — مالك أو موظف — مش هيعرف يدخل التطبيق تاني، حتى لو معاه اسم الدخول وكلمة السر، لأنه مش هيبقى ليه صلاحية.\n\nالحسابات نفسها (اللي في Firebase) مش بتتمسح — إحنا مش قادرين نمسحها من المتصفح — بس بتبقى من غير صلاحية، يعني ميتة.\n\nبعد المسح اعمل «إنشاء كل الحسابات» وهتطلع لك ١٣ حساب جديد بأسماء دخول وكلمات سر جديدة.\n\nنكمّل؟')) return;
  if(!confirm('تأكيد أخير: امسح قائمة الحسابات؟')) return;
  // ٠) نحفظ اسم الدخول ← uid قبل أي مسح، عشان «إنشاء كل الحسابات» يرجّع نفس الحسابات
  try{
    const s0 = await db.ref('roles').once('value'); const v0 = s0.val() || {}; const map = {};
    Object.keys(v0).forEach(k => { const r = v0[k] || {}; if(r.username) map[String(r.username).toLowerCase()] = { uid:k, role:r.role||'employee', name:r.name||'', email:r.email||'' } });
    try{ localStorage.setItem('roles_stash', JSON.stringify(map)) }catch(e){}
  }catch(e){}
  // ١) نحاول نمسح النود كلها مرة واحدة
  let nodeErr = null;
  try{
    await db.ref('roles').remove();
    toast('🧹 القايمة اتمسحت — اعمل «إنشاء كل الحسابات» دلوقتي','g');
    renderStaff();
    return;
  }catch(e){ nodeErr = e }
  // ٢) لو مرفوض، نمسح سجل سجل
  let keys = [];
  try{ const s = await db.ref('roles').once('value'); keys = Object.keys(s.val()||{}) }catch(e){ keys = [] }
  let ok = 0, no = 0;
  for(const k of keys){
    try{ await db.ref('roles/'+k).remove(); ok++ }catch(e){ no++ }
  }
  if(ok && !no){ toast('🧹 اتمسح '+ok+' حساب — اعمل «إنشاء كل الحسابات» دلوقتي','g'); renderStaff(); return }
  if(ok && no){ toast('اتمسح '+ok+' وفاضل '+no+' مرفوضين','r'); renderStaff(); return }
  // ٣) مفيش حاجة نفعِت: نقول السبب
  alert('مش قادر أمسح قائمة الحسابات.\n\n' + await roleDiag()
    + '\n\nالخطأ من فايربيز: ' + ((nodeErr && nodeErr.code) || 'PERMISSION_DENIED'));
}

// في القايمة: إيميل مالك بيتقري مالك حتى لو سجله لسه مكتوب موظف
const isOwnerRow = r => !!r && (r.role === 'owner' || isOwnerEmail(r.email || ''));
// أي سجل إيميله إيميل مالك ولسه مكتوب موظف: بنكتب فيه owner مرة واحدة، وبعد كده مفيش كتابة
async function reconcileOwnerRecords(rows){
  for(const [uid, r] of rows){
    if(!r || r.role === 'owner') continue;
    if(!isOwnerEmail(r.email || '')) continue;
    try{ await db.ref('roles/'+uid+'/role').set('owner') }
    catch(e){ console.warn('owner reconcile blocked', e && e.code) }
  }
}
async function renderStaff(){
  const box = el('staff-list'); if(!box) return;
  if(ROLE.role !== 'owner'){ box.innerHTML = ''; return }
  box.innerHTML = '<div class="ps">جاري التحميل...</div>';
  try{
    const snap = await db.ref('roles').once('value');
    const v = snap.val() || {};
    const rows = Object.keys(v).map(k => [k, v[k]]).sort((a,b)=>{
      const ra = isOwnerRow(a[1])?0:1, rb = isOwnerRow(b[1])?0:1;
      return ra - rb || (a[1].created||0) - (b[1].created||0);
    });
    const owners = rows.filter(r => isOwnerRow(r[1])).length;
    const emps = rows.length - owners;
    box.innerHTML = `<div class="ps" style="margin-bottom:.4rem">${owners} مالك · ${emps} موظف</div>` +
      rows.map(([uid,r]) => `<div class="srow"><div class="sico">${isOwnerRow(r)?'👑':'👤'}</div>
        <div class="sin"><div class="snm">${escH(r.name||r.username||'—')}${r.disabled?' <span style="color:#9C4A3A;font-size:.7rem">(موقوف)</span>':''}</div><div class="sus">${escH(r.username||'')}</div></div>
        <div class="schip ${isOwnerRow(r)?'schip-o':'schip-e'}">${isOwnerRow(r)?'مالك':'موظف'}</div>
        <button class="sq" title="تعديل الاسم" data-uid="${escH(uid)}" data-nm="${escH(r.name||'')}" onclick="editStaffName(this.dataset.uid,this.dataset.nm)">✏️</button>
        <button class="sq" title="كلمة سر جديدة" data-uid="${escH(uid)}" data-un="${escH(r.username||'')}" data-nm="${escH(r.name||'')}" data-rl="${r.role==='owner'?'owner':'employee'}" onclick="replaceStaffLogin(this.dataset.uid,this.dataset.un,this.dataset.nm,this.dataset.rl)">🔄</button>
        <button class="sq" title="${r.disabled?'تشغيل':'إيقاف'}" data-uid="${escH(uid)}" data-d="${r.disabled?'false':'true'}" data-nm="${escH(r.name||'')}" onclick="toggleStaff(this.dataset.uid,this.dataset.d==='true',this.dataset.nm)">${r.disabled?'▶️':'⏸️'}</button></div>`).join('');
    // تصليح هادي: إيميلات الملاك اللي سجلها لسه موظف بتتكتب owner مرة واحدة
    reconcileOwnerRecords(rows).catch(function(){});
  }catch(e){ box.innerHTML = '<div class="ps">مش قادر أقرأ الحسابات</div>' }
}
