const $ = id => document.getElementById(id);
const PHOTO_SIZE = 320, PHOTO_QUALITY = 0.6;   // ประมาณ 10-25 KB ต่อรูป
let settings = null, offset = 0, view = 'loading', isOpen = null;
let people = [], stream = null, photo = '', current = null;

const small = matchMedia('(max-width:859px)');
const show = id => {
  view = id;
  if (settings && !isOpen && (id === 'pick' || id === 'reg')) id = 'closed';
  ['loading', 'closed', 'pick', 'reg', 'shoot', 'done'].forEach(x => $(x).hidden = x !== id);
  $('teacher').hidden = !settings || !['pick', 'closed'].includes(id);
  $('hero').hidden = small.matches && !['pick', 'closed', 'loading'].includes(id);   // บนมือถือให้กล้องอยู่บนสุด ไม่ต้องเลื่อน
  scrollTo(0, 0);
};
function tick() {
  const d = new Date(Date.now() + offset), f = o => new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', ...o }).format(d);
  $('today').textContent = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('now').textContent = f({ hour: '2-digit', minute: '2-digit', hour12: false }) + ' น.';
  if (!settings) return;
  const s = settings, { date, hm, force, open } = openState(s, +d);
  if (open === isOpen) return;
  isOpen = open;
  $('teacher').textContent = open ? 'สำหรับครู: ปิดรับลงเวลา' : 'สำหรับครู: เปิดรับลงเวลา';
  const next = s.enabled ? s.dates.filter(x => x > date || (x === date && hm < s.close && force !== false)) : [];
  const rows = next.slice(0, 5).map(x => {
    const p = document.createElement('p');
    p.className = 'slot';
    p.textContent = new Intl.DateTimeFormat('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(x));
    return p;
  });
  const lead = document.createElement('p');
  lead.textContent = rows.length ? `เปิดให้ลงเวลา${s.allowOut ? '' : 'มา'} ${s.open}–${s.close} น. ในวันต่อไปนี้` : 'ยังไม่มีกำหนดเปิดครั้งถัดไป กรุณาสอบถามครูผู้ดูแล';
  $('when').replaceChildren(lead, ...rows);
  if (view === 'pick' || view === 'reg') show(view);
}
const say = (id, text) => $(id).querySelector('.msg').textContent = text || '';
function options(sel, first, items) {
  sel.replaceChildren(new Option(first, ''), ...items.map(([v, t]) => new Option(t, v)));
  sel.disabled = false;
}
function fillInst() {
  const list = [...new Set(people.map(p => p.inst))];
  options($('inst'), 'เลือกสถาบัน', list.map(x => [x, x]));
  $('insts').replaceChildren(...list.map(x => new Option(x)));
}
function fillPeople() {
  const inst = $('inst').value;
  if (!inst) { options($('person'), 'เลือกสถาบันก่อน', []); $('person').disabled = true; return; }
  options($('person'), 'เลือกชื่อ', people.filter(p => p.inst === inst).map(p => [p.id, p.name])
    .sort((a, b) => bare(a[1]).localeCompare(bare(b[1]), 'th')));
}
const bare = n => n.replace(/^(นางสาว|นาย|นาง)/, '');
function choose(p) { $('inst').value = p.inst; fillPeople(); $('person').value = p.id; }

async function load() {
  try {
    const r = await api('people');
    people = r.people; settings = r.settings; offset = r.now - Date.now(); isOpen = null;
    $('kinds').hidden = !settings.allowOut;
    if (!settings.allowOut) document.querySelector('[name=type][value=in]').checked = true;
    if (view === 'loading') view = 'pick';
    tick();
    const keep = $('person').value || localStorage.getItem('person');
    fillInst();
    const last = people.find(p => p.id === keep);
    if (last) choose(last);
  } catch (e) {
    if (view !== 'loading') return;   // มีข้อมูลเดิมอยู่แล้ว ใช้ต่อได้
    $('loadText').textContent = e.message; $('retry').hidden = false;
  }
}

function stopCam() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; }
async function startCam() {
  photo = ''; say('shoot');
  $('shot').hidden = true; $('video').hidden = false; $('live').hidden = false; $('review').hidden = true; $('snap').disabled = true;
  try {
    if (!navigator.mediaDevices) throw new Error('unsupported');
    stopCam();
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } }, audio: false });
    if ($('shoot').hidden) return stopCam();
    $('video').srcObject = stream;
    await $('video').play();
    $('snap').disabled = false;
  } catch (e) {
    say('shoot', e.name === 'NotAllowedError' ? 'ยังไม่ได้อนุญาตให้ใช้กล้อง กรุณาอนุญาตในการตั้งค่าเบราว์เซอร์แล้วลองใหม่'
      : 'เปิดกล้องไม่ได้ หากเปิดจาก LINE หรือ Facebook ให้เปิดลิงก์นี้ใน Safari หรือ Chrome แทน');
  }
}

/* ---------- ปุ่มเปิด/ปิดของครู ---------- */
let want = false;
$('teacher').onclick = () => {
  want = !isOpen;
  $('gateHead').textContent = want ? 'เปิดรับลงเวลาตอนนี้' : 'ปิดรับลงเวลาตอนนี้';
  $('gateText').textContent = want ? openState(settings, Date.now() + offset).plan ? `เปิดต่อถึง ${settings.close} น. ตามตาราง` : 'เปิดไว้จนกว่าครูจะกดปิด หรือสิ้นวันนี้' : 'นักศึกษาจะลงเวลาไม่ได้จนกว่าจะเปิดอีกครั้ง หรือถึงรอบถัดไปตามตาราง';
  $('gateOk').textContent = want ? 'เปิดรับ' : 'ปิดรับ';
  $('code').value = ''; $('gate').querySelector('.msg').textContent = '';
  $('gate').showModal(); $('code').focus();
};
$('gateNo').onclick = () => $('gate').close();
$('gate').onclose = () => $('code').value = '';   // ไม่เก็บรหัสครูไว้ในเครื่องนักศึกษา
$('gateForm').onsubmit = async e => {
  e.preventDefault();
  const btn = $('gateOk'), text = btn.textContent, msg = $('gate').querySelector('.msg');
  btn.disabled = true; btn.textContent = 'กำลังตรวจรหัส…'; msg.textContent = '';
  try {
    const r = await api('toggle', { code: $('code').value.trim(), open: want });
    settings = r.settings; offset = r.now - Date.now(); isOpen = null; tick();
    $('gate').close();
  } catch (err) { msg.textContent = err.message; $('code').select(); }
  btn.disabled = false; btn.textContent = text;
};
$('check').onclick = async () => { $('check').disabled = true; await load(); $('check').disabled = false; };

$('retry').onclick = () => { $('retry').hidden = true; $('loadText').textContent = 'กำลังโหลดรายชื่อ…'; load(); };
$('inst').onchange = fillPeople;
$('pick').onsubmit = e => {
  e.preventDefault(); say('pick');
  current = people.find(p => p.id === $('person').value);
  current.type = new FormData($('pick')).get('type');
  $('who').textContent = current.name + ' · ' + (current.type === 'in' ? 'มาถึงโรงเรียน' : 'กลับ');
  show('shoot'); startCam();
};
$('cancel').onclick = () => { stopCam(); show('pick'); };
$('again').onclick = startCam;
$('snap').onclick = () => {
  const v = $('video'), s = Math.min(v.videoWidth, v.videoHeight), c = document.createElement('canvas');
  if (!s) return;
  c.width = c.height = PHOTO_SIZE;
  c.getContext('2d').drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  photo = c.toDataURL('image/jpeg', PHOTO_QUALITY);
  stopCam();
  $('shot').src = photo; $('shot').hidden = false; $('video').hidden = true; $('live').hidden = true; $('review').hidden = false;
};
$('send').onclick = async () => {
  $('send').disabled = $('again').disabled = true; $('send').textContent = 'กำลังบันทึก…'; say('shoot');
  try {
    const r = await api('checkin', { id: current.id, type: current.type, photo });
    localStorage.setItem('person', current.id);
    $('doneWho').textContent = current.name;
    $('doneTime').textContent = r.time.slice(0, 5) + ' น.';
    $('doneText').textContent = 'บันทึกเวลา' + r.type + 'แล้ว' + (r.status && r.status !== 'ปกติ' ? ' (' + r.status + ')' : '');
    show('done');
  } catch (e) { say('shoot', e.message); }
  $('send').disabled = $('again').disabled = false; $('send').textContent = 'ยืนยันลงเวลา';
};
$('finish').onclick = () => { if (settings.allowOut) $('pick').querySelectorAll('[name=type]').forEach(x => x.checked = false); show('pick'); };

$('toReg').onclick = () => { say('reg'); show('reg'); };
$('regBack').onclick = () => show('pick');
$('reg').onsubmit = async e => {
  e.preventDefault(); say('reg');
  const btn = $('reg').querySelector('.main'); btn.disabled = true;
  try {
    const { person } = await api('register', Object.fromEntries(new FormData($('reg'))));
    people.push(person); fillInst(); choose(person); $('reg').reset(); show('pick');
  } catch (err) { say('reg', err.message); }
  btn.disabled = false;
};
addEventListener('pagehide', stopCam);
tick(); setInterval(tick, 5000);
// กลับมาเปิดหน้าเดิมที่ค้างไว้ ให้ดึงการตั้งค่าล่าสุดของครู
document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'pick') load(); });
load();
