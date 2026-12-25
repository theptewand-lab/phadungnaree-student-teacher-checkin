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
    const keep = $('inst').value, list = [...new Set(d.rows.map(r => r.inst))].sort((a, b) => a.localeCompare(b, 'th'));
    $('inst').replaceChildren(new Option('ทุกสถาบัน', ''), ...list.map(x => new Option(x, x)));
    if (list.includes(keep)) $('inst').value = keep;
    draw(); loadPhotos(date, mine);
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
  b.type = 'button'; b.setAttribute('aria-label', 'ดูรูป' + name + ' ' + r.name);
  img.alt = ''; img.dataset.id = s.photo; img.hidden = !cache[s.photo]; if (cache[s.photo]) img.src = cache[s.photo];
  b.onclick = () => {
    if (!cache[s.photo]) return;
    $('big').querySelector('img').src = cache[s.photo];
    $('big').querySelector('p').textContent = `${r.name} · ${name} ${s.time} น.`;
    $('big').showModal();
  };
  b.append(img); box.append(b, `${name} ${s.time}`);
  return box;
}

function draw() {
  if (!data) return;
  const rows = scope();
  $('tiles').replaceChildren(...KINDS.map(([k, t]) => {
    const b = el('button', 'tile'); b.type = 'button'; b.setAttribute('aria-pressed', k === kind);
    b.append(el('b', '', rows.filter(r => fits(r, k)).length), t);
    b.onclick = () => { kind = k; draw(); };
    return b;
  }));
  const list = rows.filter(r => fits(r, kind)).map(r => {
    const row = el('div', 'row'), who = el('div');
    who.append(el('b', '', r.name), el('small', '', [r.inst, r.major].filter(Boolean).join(' · ')));
    if (r.mentor) who.append(el('small', '', 'ครูพี่เลี้ยง ' + r.mentor));
    if (r.self) who.append(el('small', 's-late', 'ลงทะเบียนชื่อเอง ควรตรวจสอบ'));
    row.append(who, el('div', 'st s-' + state(r), label(r)), shot(r, 'in', 'มา'), shot(r, 'out', 'กลับ'));
    return row;
  });
  $('list').replaceChildren(...(list.length ? list : [el('p', 'note', 'ไม่มีรายชื่อตามเงื่อนไขนี้')]));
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
  const out = [['วันที่', 'ชื่อ-สกุล', 'สถาบัน', 'สาขาวิชา', 'สถานะ', 'เวลามา', 'เวลากลับ'],
    ...scope().filter(r => fits(r, kind)).map(r => [data.date, r.name, r.inst, r.major, label(r), r.in && r.in.time, r.out && r.out.time])];
  const a = el('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + out.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = `ลงเวลา_${data.date}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('date').value = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
if (code) load();
