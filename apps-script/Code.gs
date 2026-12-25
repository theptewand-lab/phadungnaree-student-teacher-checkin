/**
 * ระบบลงเวลานักศึกษาฝึกประสบการณ์วิชาชีพครู โรงเรียนผดุงนารี (หลังบ้าน)
 * ติดตั้ง: ดู README.md — ต้องมีไฟล์ Config.gs ที่กำหนด SOURCE_SHEET_ID
 */
const TZ = 'Asia/Bangkok';
const LATE_AFTER = '08:00';          // มาหลังเวลานี้ = สาย
const MAX_PHOTO_CHARS = 90000;       // จำกัดขนาดรูป (~65 KB)
const MAX_PEOPLE = 400;
const T_PEOPLE = 'รายชื่อ', T_LOG = 'ลงเวลา';
const H_PEOPLE = ['รหัส', 'คำนำหน้า', 'ชื่อ-สกุล', 'สถาบัน', 'สาขาวิชา', 'กลุ่มสาระ/งาน', 'ครูพี่เลี้ยง', 'ที่มา', 'ใช้งาน'];
const H_LOG = ['วันที่', 'เวลา', 'รหัส', 'ชื่อ-สกุล', 'สถาบัน', 'ประเภท', 'สถานะ', 'ไฟล์รูป'];

/** รันครั้งเดียวตอนติดตั้ง: สร้างชีทลงเวลา โฟลเดอร์รูป รายชื่อ และรหัสครู */
function setup() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('DB_ID')) {
    const ss = SpreadsheetApp.create('ลงเวลานักศึกษาฝึกสอน โรงเรียนผดุงนารี');
    const a = ss.getSheets()[0].setName(T_PEOPLE), b = ss.insertSheet(T_LOG);
    append_(a, [H_PEOPLE]); append_(b, [H_LOG]);
    a.setFrozenRows(1); b.setFrozenRows(1);
    append_(a, buildRoster_(readSource_()));
    p.setProperty('DB_ID', ss.getId());
  }
  if (!p.getProperty('FOLDER_ID')) {
    p.setProperty('FOLDER_ID', DriveApp.createFolder('รูป selfie ลงเวลานักศึกษาฝึกสอน').getId());
  }
  if (!p.getProperty('TEACHER_CODE')) {
    p.setProperty('TEACHER_CODE', Utilities.getUuid().replace(/-/g, '').slice(0, 10));
  }
  Logger.log('ชีทลงเวลา: https://docs.google.com/spreadsheets/d/' + p.getProperty('DB_ID'));
  Logger.log('รหัสเข้า dashboard ครู: ' + p.getProperty('TEACHER_CODE'));
}

function doGet() { return json_({ ok: true, service: 'attendance' }); }

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    const fn = { people: people_, register: register_, checkin: checkin_, day: day_, photos: photos_ }[b.action];
    if (!fn) throw userError_('ไม่รู้จักคำสั่ง');
    if (b.action === 'day' || b.action === 'photos') auth_(b.code);
    return json_(Object.assign({ ok: true }, fn(b)));
  } catch (err) {
    if (!err.isUser) console.error(err.stack || err);
    return json_({ ok: false, error: err.isUser ? err.message : 'ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง' });
  }
}

/* ---------- นักศึกษา ---------- */
function people_() {
  return { people: activePeople_().map(function (x) { return { id: x.id, name: x.title + x.name, inst: x.inst }; }) };
}

function register_(b) {
  const title = clean_(b.title, 10), name = clean_(b.name, 80), inst = clean_(b.inst, 100), major = clean_(b.major, 80);
  if (['นาย', 'นาง', 'นางสาว'].indexOf(title) < 0) throw userError_('กรุณาเลือกคำนำหน้า');
  if (name.split(' ').length < 2) throw userError_('กรุณากรอกทั้งชื่อและนามสกุล');
  if (!inst) throw userError_('กรุณากรอกสถาบัน');
  return locked_(function () {
    const all = readPeople_();
    const dup = all.filter(function (x) { return x.name === name; })[0];
    if (dup) throw userError_('มีชื่อนี้ในระบบแล้ว (' + dup.inst + ') กรุณาเลือกจากรายชื่อ หรือติดต่อครูผู้ดูแล');
    if (all.length >= MAX_PEOPLE) throw userError_('รายชื่อเต็ม กรุณาติดต่อครูผู้ดูแล');
    const id = newId_();
    append_(sheet_(T_PEOPLE), [[id, title, name, inst, major, '', '', 'ลงทะเบียนเอง', 'ใช่']]);
    return { person: { id: id, name: title + name, inst: inst } };
  });
}

function checkin_(b) {
  const type = b.type === 'in' ? 'มา' : b.type === 'out' ? 'กลับ' : '';
  if (!type) throw userError_('กรุณาเลือก มา หรือ กลับ');
  const m = /^data:image\/jpeg;base64,(\/9j\/[A-Za-z0-9+\/=]+)$/.exec(String(b.photo || ''));
  if (!m) throw userError_('ต้องถ่ายรูป selfie ก่อนลงเวลา');
  if (m[1].length > MAX_PHOTO_CHARS) throw userError_('รูปใหญ่เกินไป กรุณาถ่ายใหม่');
  const who = activePeople_().filter(function (x) { return x.id === b.id; })[0];
  if (!who) throw userError_('ไม่พบชื่อในระบบ');

  const now = new Date();                       // ใช้เวลาเซิร์ฟเวอร์ ไม่ใช้เวลาเครื่องนักศึกษา
  const date = Utilities.formatDate(now, TZ, 'yyyy-MM-dd'), time = Utilities.formatDate(now, TZ, 'HH:mm:ss');
  assertNotLogged_(date, who.id, type);
  const blob = Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', [date, type, who.name].join('_') + '.jpg');
  const file = DriveApp.getFolderById(prop_('FOLDER_ID')).createFile(blob);
  try {
    return locked_(function () {
      assertNotLogged_(date, who.id, type);
      const status = type === 'มา' ? (time.slice(0, 5) > LATE_AFTER ? 'สาย' : 'ปกติ') : '';
      append_(sheet_(T_LOG), [[date, time, who.id, who.title + who.name, who.inst, type, status, file.getId()]]);
      return { date: date, time: time, type: type, status: status };
    });
  } catch (err) { file.setTrashed(true); throw err; }
}

function assertNotLogged_(date, id, type) {
  const old = readLog_(date).filter(function (r) { return r.id === id && r.type === type; })[0];
  if (old) throw userError_('วันนี้ลงเวลา "' + type + '" ไปแล้ว เวลา ' + old.time.slice(0, 5) + ' น.');
}

/* ---------- ครู ---------- */
function day_(b) {
  const date = String(b.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw userError_('วันที่ไม่ถูกต้อง');
  const log = readLog_(date), leave = leaveOn_(date), byId = {};
  const rows = readPeople_().filter(function (x) {
    return x.active || log.some(function (r) { return r.id === x.id; });
  }).map(function (x) {
    return byId[x.id] = { id: x.id, name: x.title + x.name, inst: x.inst, major: x.major, mentor: x.mentor, self: x.origin === 'ลงทะเบียนเอง',
      leave: leaveFor_(leave, x.name), in: null, out: null };
  });
  log.forEach(function (r) {
    if (byId[r.id]) byId[r.id][r.type === 'มา' ? 'in' : 'out'] = { time: r.time.slice(0, 5), late: r.status === 'สาย', photo: r.file };
  });
  return { date: date, lateAfter: LATE_AFTER, rows: rows };
}

function photos_(b) {
  const want = (b.ids || []).slice(0, 12), known = {}, out = {};
  readLog_(String(b.date)).forEach(function (r) { known[r.file] = true; });   // ส่งเฉพาะรูปที่อยู่ในบันทึก
  want.forEach(function (id) {
    if (!known[id]) return;
    try { out[id] = 'data:image/jpeg;base64,' + Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes()); }
    catch (err) { out[id] = ''; }
  });
  return { photos: out };
}

function auth_(code) {
  const real = prop_('TEACHER_CODE');
  if (!real || String(code || '') !== real) { Utilities.sleep(1500); throw userError_('รหัสครูไม่ถูกต้อง'); }
}

/* ---------- รายชื่อจากชีทใบลา ---------- */
function readSource_() {
  return SpreadsheetApp.openById(SOURCE_SHEET_ID).getSheetByName('LeaveRequests').getDataRange().getValues().slice(1);
}

/** รวมชื่อซ้ำ/สะกดต่างกันเล็กน้อย แล้วใช้ค่าที่กรอกบ่อยที่สุด */
function buildRoster_(src) {
  const groups = [];
  src.forEach(function (r) {
    const name = bare_(r[3]);
    if (!name) return;
    let g = groups.filter(function (x) { return x.names[name]; })[0] ||
            groups.filter(function (x) { return Object.keys(x.names).some(function (n) { return similar_(n, name); }); })[0];
    if (!g) groups.push(g = { names: {}, title: {}, inst: {}, major: {}, dept: {}, mentor: {} });
    const t = /^(นางสาว|นางสาง|นาย|นาง)/.exec(clean_(r[3], 100));
    vote_(g.names, name); vote_(g.title, t ? t[1].replace('นางสาง', 'นางสาว') : '');
    vote_(g.inst, clean_(r[5], 100).replace(/ราชภัฎ/g, 'ราชภัฏ'));
    vote_(g.major, clean_(r[6], 80)); vote_(g.dept, clean_(r[7], 80)); vote_(g.mentor, clean_(r[16], 80));
  });
  return groups.map(function (g) {
    return [newId_(), top_(g.title), top_(g.names), top_(g.inst), top_(g.major), top_(g.dept), top_(g.mentor), 'ชีทใบลา', 'ใช่'];
  }).sort(function (a, b) { return a[2].localeCompare(b[2], 'th'); });
}

function leaveOn_(date) {
  const out = {};
  try {
    readSource_().forEach(function (r) {
      const s = ymd_(r[10]), e = ymd_(r[11]) || s;
      if (s && s <= date && date <= e) out[bare_(r[3])] = clean_(r[8], 40) || 'ลา';
    });
  } catch (err) { console.error('อ่านชีทใบลาไม่ได้: ' + err); }
  return out;
}

function leaveFor_(leave, name) {
  const key = leave[name] ? name : Object.keys(leave).filter(function (n) { return similar_(n, name); })[0];
  return key ? leave[key] || 'ลา' : '';
}

function bare_(s) { return clean_(s, 100).replace(/^(นางสาว|นางสาง|นาย|นาง)\s*/, ''); }
function vote_(o, k) { if (k) o[k] = (o[k] || 0) + 1; }
function top_(o) { return Object.keys(o).sort(function (a, b) { return o[b] - o[a]; })[0] || ''; }
function similar_(a, b) {
  if (Math.min(a.length, b.length) < 10 || Math.abs(a.length - b.length) > 2) return false;
  let prev = Array.from({ length: b.length + 1 }, function (_, i) { return i; });
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] <= 2;
}

/* ---------- ตัวช่วย ---------- */
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function sheet_(name) { return SpreadsheetApp.openById(prop_('DB_ID')).getSheetByName(name); }
function readPeople_() {
  return sheet_(T_PEOPLE).getDataRange().getValues().slice(1).filter(function (r) { return r[0]; }).map(function (r) {
    return { id: String(r[0]), title: r[1], name: String(r[2]), inst: r[3], major: r[4], mentor: r[6], origin: r[7], active: r[8] === 'ใช่' };
  });
}
function activePeople_() { return readPeople_().filter(function (x) { return x.active; }); }
function readLog_(date) {
  return sheet_(T_LOG).getDataRange().getValues().slice(1).filter(function (r) { return ymd_(r[0]) === date; }).map(function (r) {
    return { time: String(r[1]), id: String(r[2]), type: r[5], status: r[6], file: r[7] };
  });
}
/** เขียนเป็นข้อความล้วน กันชีทแปลงวันที่และกันสูตรแฝง */
function append_(sh, rows) {
  if (!rows.length) return;
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setNumberFormat('@').setValues(rows);
  SpreadsheetApp.flush();
}
function locked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw userError_('มีผู้ใช้งานพร้อมกันจำนวนมาก กรุณากดอีกครั้ง');
  try { return fn(); } finally { lock.releaseLock(); }
}
function ymd_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return String(v || '').slice(0, 10);
}
function newId_() { return Utilities.getUuid().slice(0, 8); }
function clean_(s, n) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n); }
function userError_(msg) { const e = new Error(msg); e.isUser = true; return e; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
