const $ = id => document.getElementById(id);
const KINDS = [['all', 'ทั้งหมด'], ['came', 'มาแล้ว'], ['late', 'สาย'], ['leave', 'ลา'], ['none', 'ยังไม่ลงเวลา']];
let code = sessionStorage.getItem('code') || '', data = null, kind = 'all', cache = {}, seq = 0;

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const state = r => r.in ? (r.in.late ? 'late' : 'ok') : r.leave ? 'leave' : 'none';
const label = r => ({ ok: 'มาปกติ', late: 'สาย', leave: r.leave, none: 'ยังไม่ลงเวลา' })[state(r)];
const fits = (r, k) => k === 'all' || (k === 'came' ? !!r.in : state(r) === k);
const scope = () => data.rows.filter(r => (!$('inst').value || r.inst === $('inst').value) && r.name.includes($('q').value.trim()));

async function load() {
  const mine = ++seq, date = $('date').value;
  if (!date) return;
  $('err').textContent = ''; $('reload').disabled = true; $('reload').textContent = 'กำลังโหลด…';
  try {
    const d = await api('day', { code, date });
    if (mine !== seq) return;
    data = d; sessionStorage.setItem('code', code);
    $('login').hidden = true; $('app').hidden = false;
    const keep = $('inst').value, list = [...new Set(d.rows.map(r => r.inst))];
    $('inst').replaceChildren(new Option('ทุกสถาบัน', ''), ...list.map(x => new Option(x, x)));
    if (list.includes(keep)) $('inst').value = keep;
    showState(); draw(); loadPhotos(date, mine);
  } catch (e) {
    if (mine !== seq) return;
    if ($('app').hidden || e.message.includes('รหัสครู')) {
      sessionStorage.removeItem('code'); $('app').hidden = true; $('login').hidden = false; $('login').querySelector('.msg').textContent = e.message;
    } else {
      data = null; $('tiles').replaceChildren(); $('list').replaceChildren(); $('err').textContent = e.message;
    }
  } finally { if (mine === seq) { $('reload').disabled = false; $('reload').textContent = 'โหลดใหม่'; } }
}

function shot(r, key, name) {
  const box = el('div', 'shot'), s = r[key];
  if (!s) { box.textContent = name + ' –'; return box; }
  const b = el('button'), img = el('img');
  b.type = 'button'; b.setAttribute('aria-label', 'ดูหรือแก้ไขเวลา' + name + ' ' + r.name);
  img.alt = ''; img.dataset.id = s.photo; img.hidden = !cache[s.photo]; if (cache[s.photo]) img.src = cache[s.photo];
  b.onclick = () => {
    openEdit(r, key);
  };
  b.append(img); box.append(b, `${name} ${s.time}`);
  if (s.edited) box.append(el('small', '', 'ครูแก้ไข'));
  if (s.early) box.append(el('em', '', 'ก่อนเวลา'));
  return box;
}

/* ---------- ตั้งค่าเปิดปิด ---------- */
let dates = [];
const setForm = $('setForm').elements;
const thai = d => new Intl.DateTimeFormat('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(d));
function showState() {
  const s = data.settings, { date: today, force, open } = openState(s, Date.now());
  const next = s.dates.filter(d => d >= today);
  $('flip').textContent = open ? 'ปิดรับตอนนี้' : 'เปิดรับตอนนี้';
  const plan = !s.enabled ? 'ระบบปิดอยู่ นักศึกษาลงเวลาไม่ได้'
    : !next.length ? 'ไม่มีวันเปิดที่จะถึง นักศึกษาลงเวลาไม่ได้'
    : `เปิด${s.allowOut ? '' : 'เฉพาะเวลามา'} ${s.open}–${s.close} น. วันที่ ${next.slice(0, 4).map(thai).join(', ')}${next.length > 4 ? ` และอีก ${next.length - 4} วัน` : ''}`;
  $('state').textContent = force === null ? plan : force ? 'ครูเปิดรับลงเวลาอยู่ จนกว่าจะกดปิดหรือสิ้นวันนี้' : 'ครูปิดรับลงเวลาวันนี้แล้ว';
}
function drawDates() {
  $('dates').replaceChildren(...dates.map(d => {
    const li = el('li', '', thai(d)), b = el('button', 'link danger', 'ลบ');
    b.type = 'button'; b.setAttribute('aria-label', 'ลบวันที่ ' + thai(d));
    b.onclick = () => { dates = dates.filter(x => x !== d); drawDates(); };
    li.append(b); return li;
  }));
  if (!dates.length) $('dates').append(el('li', '', 'ยังไม่มีวันที่เปิด'));
}
function addDate() {
  const d = $('newDate').value;
  if (d && !dates.includes(d)) dates = [...dates, d].sort();
  $('newDate').value = ''; drawDates();
}
$('addDate').onclick = addDate;
$('openSet').onclick = () => {
  const s = data && data.settings;
  if (!s) return;
  setForm.enabled.checked = s.enabled; setForm.allowOut.checked = s.allowOut; setForm.open.value = s.open; setForm.close.value = s.close;
  dates = [...s.dates]; drawDates(); $('set').querySelector('.msg').textContent = '';
  $('set').showModal();
};
$('flip').onclick = async () => {
  if (!data) return;
  $('flip').disabled = true; $('err').textContent = '';
  try { data.settings = (await api('toggle', { code, open: !openState(data.settings, Date.now()).open })).settings; }
  catch (e) { $('err').textContent = e.message; }
  showState(); $('flip').disabled = false;
};
setInterval(() => { if (data) showState(); }, 15000);   // ปุ่มเปลี่ยนตามเวลาในตาราง
$('setClose').onclick = () => $('set').close();
$('setForm').onsubmit = async e => {
  e.preventDefault(); addDate();
  const btn = $('set').querySelector('.main'); btn.disabled = true;
  try {
    const r = await api('settings', { code, settings: { enabled: setForm.enabled.checked, allowOut: setForm.allowOut.checked, open: setForm.open.value, close: setForm.close.value, dates } });
    data.settings = r.settings; showState(); $('set').close();
  } catch (err) { $('set').querySelector('.msg').textContent = err.message; }
  btn.disabled = false;
};

/* ---------- แก้ไข / ลบ ---------- */
let editing = null;
const form = $('edit').elements;
function statusOptions(pick) {
  const list = ['ปกติ', form.type.value === 'in' ? 'สาย' : 'กลับก่อนเวลา'];
  const auto = form.type.value === 'in' ? form.time.value > data.lateAfter : form.time.value < data.leaveBefore;
  form.status.replaceChildren(...list.map(x => new Option(x, x)));
  form.status.value = pick || list[auto ? 1 : 0];
}
function confirmDelete(on) { $('sure').hidden = !on; $('acts').hidden = on; }
function openEdit(r, key) {
  const s = r[key];
  editing = { file: s.photo, date: data.date };
  $('bigImg').hidden = !cache[s.photo]; $('bigImg').src = cache[s.photo] || '';
  $('bigWho').textContent = r.name;
  form.type.value = key; form.time.value = s.time;
  statusOptions(s.late ? 'สาย' : s.early ? 'กลับก่อนเวลา' : 'ปกติ');
  $('big').querySelector('.msg').textContent = ''; confirmDelete(false);
  $('big').showModal();
}
async function change(action, extra) {
  const btns = $('big').querySelectorAll('button'), msg = $('big').querySelector('.msg');
  btns.forEach(b => b.disabled = true); msg.textContent = '';
  try {
    const res = await api(action, { code, ...editing, ...extra });
    $('big').close();
    await load();
    if (res.photo === false) $('err').textContent = 'ลบเวลาแล้ว แต่ลบรูปไม่ได้ กรุณาลบรูปในโฟลเดอร์ Google Drive';
  } catch (e) { msg.textContent = e.message; confirmDelete(false); }
  btns.forEach(b => b.disabled = false);
}
form.type.onchange = form.time.onchange = () => statusOptions();
$('edit').onsubmit = e => { e.preventDefault(); change('edit', { type: form.type.value, time: form.time.value, status: form.status.value }); };
$('close').onclick = () => $('big').close();
$('del').onclick = () => { confirmDelete(true); $('keep').focus(); };
$('keep').onclick = () => confirmDelete(false);
$('yes').onclick = () => change('remove');

function line(r) {
  const row = el('div', 'row'), who = el('div');
  who.append(el('b', '', r.name));
  if (r.major) who.append(el('small', '', r.major));
  if (r.mentor) who.append(el('small', '', 'ครูพี่เลี้ยง ' + r.mentor));
  if (r.self) who.append(el('small', 'warn', 'ลงทะเบียนชื่อเอง ควรตรวจสอบ'));
  row.append(who, el('div', 'st s-' + state(r), label(r)), shot(r, 'in', 'มา'), shot(r, 'out', 'กลับ'));
  return row;
}

function draw() {
  if (!data) return;
  const rows = scope();
  $('tiles').replaceChildren(...KINDS.map(([k, t]) => {
    const b = el('button', 'tile t-' + k); b.type = 'button'; b.setAttribute('aria-pressed', k === kind);
    b.append(el('b', '', rows.filter(r => fits(r, k)).length), t);
    b.onclick = () => { kind = k; draw(); };
    return b;
  }));
  const groups = new Map();
  rows.filter(r => fits(r, kind)).forEach(r => groups.has(r.inst) ? groups.get(r.inst).push(r) : groups.set(r.inst, [r]));
  const cards = [...groups].map(([inst, list]) => {
    const card = el('section', 'card group'), h = el('h2', '', inst);
    h.append(el('small', '', list.length + ' คน'));
    card.append(h, ...list.map(line));
    return card;
  });
  $('list').replaceChildren(...(cards.length ? cards : [el('p', 'card note', 'ไม่มีรายชื่อตามเงื่อนไขนี้')]));
}

async function loadPhotos(date, mine) {
  const ids = data.rows.flatMap(r => [r.in, r.out]).filter(s => s && !cache[s.photo]).map(s => s.photo);
  for (let i = 0; i < ids.length && mine === seq; i += 12) {
    try {
      const { photos } = await api('photos', { code, date, ids: ids.slice(i, i + 12) });
      if (mine !== seq) return;
      Object.assign(cache, photos);
      document.querySelectorAll('#list img').forEach(m => { if (photos[m.dataset.id]) { m.src = photos[m.dataset.id]; m.hidden = false; } });
    } catch (e) { if (mine === seq) $('err').textContent = 'โหลดรูปบางส่วนไม่ได้ กดโหลดใหม่อีกครั้ง'; return; }
  }
}

$('login').onsubmit = e => { e.preventDefault(); $('login').querySelector('.msg').textContent = ''; code = $('code').value.trim(); load(); };
$('date').onchange = $('reload').onclick = load;
$('inst').onchange = $('q').oninput = draw;
$('csv').onclick = () => {
  if (!data) return;
  const q = v => { v = String(v || ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const out = [['วันที่', 'ชื่อ-สกุล', 'สถาบัน', 'สาขาวิชา', 'สถานะ', 'เวลามา', 'เวลากลับ', 'หมายเหตุ'],
    ...scope().filter(r => fits(r, kind)).map(r => [data.date, r.name, r.inst, r.major, label(r), r.in && r.in.time, r.out && r.out.time, r.out && r.out.early ? 'กลับก่อนเวลา' : ''])];
  const a = el('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + out.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = `ลงเวลา_${data.date}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('date').value = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
if (code) load();
