const $ = id => document.getElementById(id);
const PHOTO_SIZE = 320, PHOTO_QUALITY = 0.6;   // ประมาณ 10-25 KB ต่อรูป
let people = [], stream = null, photo = '', current = null;

const show = id => ['pick', 'reg', 'shoot', 'done'].forEach(x => $(x).hidden = x !== id);
const say = (id, text) => $(id).querySelector('.msg').textContent = text || '';
function options(sel, first, items) {
  sel.replaceChildren(new Option(first, ''), ...items.map(([v, t]) => new Option(t, v)));
  sel.disabled = false;
}
function fillInst() {
  const list = [...new Set(people.map(p => p.inst))].sort((a, b) => a.localeCompare(b, 'th'));
  options($('inst'), 'เลือกสถาบัน', list.map(x => [x, x]));
  $('insts').replaceChildren(...list.map(x => new Option(x)));
}
function fillPeople() {
  const inst = $('inst').value;
  if (!inst) { options($('person'), 'เลือกสถาบันก่อน', []); $('person').disabled = true; return; }
  options($('person'), 'เลือกชื่อ', people.filter(p => p.inst === inst).map(p => [p.id, p.name]));
}
function choose(p) { $('inst').value = p.inst; fillPeople(); $('person').value = p.id; }

async function load() {
  try {
    people = (await api('people')).people;
    fillInst();
    const last = people.find(p => p.id === localStorage.getItem('person'));
    if (last) choose(last);
  } catch (e) { $('inst').options[0].textContent = 'โหลดรายชื่อไม่ได้'; say('pick', e.message); }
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
    $('doneText').textContent = 'บันทึกเวลา' + r.type + 'แล้ว' + (r.status === 'สาย' ? ' (สาย)' : '');
    show('done');
  } catch (e) { say('shoot', e.message); }
  $('send').disabled = $('again').disabled = false; $('send').textContent = 'ยืนยันลงเวลา';
};
$('finish').onclick = () => { $('pick').querySelectorAll('[name=type]').forEach(x => x.checked = false); show('pick'); };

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
load();
