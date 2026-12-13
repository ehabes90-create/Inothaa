/* أنوثه — الأدوار والصلاحيات (مالك / موظف) */
// ══════════════════════════════════════════
//  ROLES & PERMISSIONS
// ══════════════════════════════════════════
const STAFF_DOMAIN = '@anotha.app';
const EMPLOYEE_PAGES = ['pg-sales','pg-stock'];
let ROLE = { role:'owner', name:'', uid:'', username:'' };
let newRole = 'employee';

function roleEmail(u){
  u = (u||'').trim().toLowerCase();
  if(!u) return '';
  return u.indexOf('@') > -1 ? u : u.replace(/\s+/g,'') + STAFF_DOMAIN;
}
async function loadRole(u){
  if(!window._db || !u) return null;
  try{
    const snap = await db.ref('roles/'+u.uid).once('value');
    let r = snap.val();
    if(!r){
      const all = await db.ref('roles').once('value');
      const v = all.val() || {};
      if(Object.keys(v).length === 0){
        const base = (u.email||'').split('@')[0];
        r = { name:base, username:base, role:'owner', email:u.email, created:Date.now() };
        await db.ref('roles/'+u.uid).set(r);
      } else {
        return { role:'none', name:'', username:'', uid:u.uid };
      }
    }
    return { role: r.role==='owner' ? 'owner' : 'employee', name:r.name||'', username:r.username||'', uid:u.uid };
  }catch(e){ console.warn('ROLE:', e); return null; }
}
function applyRole(){
  const owner = ROLE.role === 'owner';
  document.querySelectorAll('[data-owner-only]').forEach(n => { n.style.display = owner ? '' : 'none' });
  const hide = ['nb-dash','nb-acc','nb-orders','nb-set'];
  hide.forEach(id => { const b = el(id); if(b) b.style.display = owner ? '' : 'none' });
  const tag = el('role-tag');
  if(tag){ tag.style.display=''; tag.textContent = owner ? '👑 مالك' : '👤 موظف'; tag.className = 'schip ' + (owner?'schip-o':'schip-e'); }
  const who = el('role-name'); if(who) who.textContent = ROLE.name || '';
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
async function renderStaff(){
  const box = el('staff-list'); if(!box) return;
  if(ROLE.role !== 'owner'){ box.innerHTML = ''; return }
  box.innerHTML = '<div class="ps">جاري التحميل...</div>';
  try{
    const snap = await db.ref('roles').once('value');
    const v = snap.val() || {};
    const rows = Object.keys(v).map(k => [k, v[k]]).sort((a,b)=>{
      const ra = a[1].role==='owner'?0:1, rb = b[1].role==='owner'?0:1;
      return ra - rb || (a[1].created||0) - (b[1].created||0);
    });
    const owners = rows.filter(r => r[1].role==='owner').length;
    const emps = rows.length - owners;
    box.innerHTML = `<div class="ps" style="margin-bottom:.4rem">${owners} مالك · ${emps} موظف</div>` +
      rows.map(([uid,r]) => `<div class="srow"><div class="sico">${r.role==='owner'?'👑':'👤'}</div>
        <div class="sin"><div class="snm">${r.name||r.username||'—'}</div><div class="sus">${r.username||''}</div></div>
        <div class="schip ${r.role==='owner'?'schip-o':'schip-e'}">${r.role==='owner'?'مالك':'موظف'}</div></div>`).join('');
  }catch(e){ box.innerHTML = '<div class="ps">مش قادر أقرأ الحسابات</div>' }
}
