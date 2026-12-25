/**
 * ระบบลงเวลานักศึกษาฝึกประสบการณ์วิชาชีพครู โรงเรียนผดุงนารี (หลังบ้าน)
 * ติดตั้ง: ดู README.md — ต้องมีไฟล์ Config.gs ที่กำหนด ROSTER_SHEET_ID และ SOURCE_SHEET_ID
 */
const TZ = 'Asia/Bangkok';
const LATE_AFTER = '07:40';          // มาหลังเวลานี้ = สาย
const LEAVE_BEFORE = '15:50';        // กลับก่อนเวลานี้ = กลับก่อนเวลา
const SYNC_SECONDS = 600;            // ดึงรายชื่อจากชีทต้นทางใหม่ทุก 10 นาที
// ค่าเริ่มต้นของการเปิดระบบ ครูปรับได้จากปุ่ม "ตั้งค่าเปิดปิด" ใน dashboard
const DEFAULT_SETTINGS = { enabled: true, dates: ['2026-12-28', '2026-12-30'], open: '06:00', close: '09:00', allowOut: false };
const MAX_PHOTO_CHARS = 90000;       // จำกัดขนาดรูป (~65 KB)
const MAX_PEOPLE = 400;
const T_PEOPLE = 'รายชื่อ', T_LOG = 'ลงเวลา';
const H_PEOPLE = ['รหัส', 'คำนำหน้า', 'ชื่อ-สกุล', 'สถาบัน', 'สาขาวิชา', 'กลุ่มสาระ/งาน', 'ครูพี่เลี้ยง', 'ใช้งาน'];
const SELF = 'ใช่ (ลงทะเบียนเอง)';   // ครูเปลี่ยนเป็น "ใช่" เมื่อตรวจแล้ว หรือ "ไม่" เพื่อซ่อน
const H_LOG = ['วันที่', 'เวลา', 'รหัส', 'ชื่อ-สกุล', 'สถาบัน', 'ประเภท', 'สถานะ', 'ไฟล์รูป', 'ครูแก้ไขล่าสุด'];

/** รันครั้งเดียวตอนติดตั้ง: สร้างชีทลงเวลา โฟลเดอร์รูป รายชื่อ และรหัสครู */
function setup() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('DB_ID')) {
    const ss = SpreadsheetApp.create('ลงเวลานักศึกษาฝึกสอน โรงเรียนผดุงนารี');
    const a = ss.getSheets()[0].setName(T_PEOPLE), b = ss.insertSheet(T_LOG);
    append_(a, [H_PEOPLE]); append_(b, [H_LOG]);
    a.setFrozenRows(1); b.setFrozenRows(1);
    p.setProperty('DB_ID', ss.getId());
    syncRoster_();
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
    const fn = { people: people_, register: register_, checkin: checkin_, day: day_, photos: photos_, edit: edit_, remove: remove_, settings: saveSettings_, toggle: toggle_ }[b.action];
    if (!fn) throw userError_('ไม่รู้จักคำสั่ง');
    if (['people', 'register', 'checkin'].indexOf(b.action) < 0) auth_(b.code);   // นอกจากนี้ต้องใช้รหัสครู
    return json_(Object.assign({ ok: true }, fn(b)));
  } catch (err) {
    if (!err.isUser) console.error(err.stack || err);
    return json_({ ok: false, error: err.isUser ? err.message : 'ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง' });
  }
}

/* ---------- นักศึกษา ---------- */
function people_() {
  autoSync_();
  return { now: Date.now(), settings: settings_(), people: activePeople_().map(function (x) { return { id: x.id, name: x.title + x.name, inst: x.inst }; }) };
}

function register_(b) {
  assertOpen_();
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
    addRow_(T_PEOPLE, { 'รหัส': id, 'คำนำหน้า': title, 'ชื่อ-สกุล': name, 'สถาบัน': inst, 'สาขาวิชา': major, 'ใช้งาน': SELF });
    return { person: { id: id, name: title + name, inst: inst } };
  });
}

function checkin_(b) {
  const type = b.type === 'in' ? 'มา' : b.type === 'out' ? 'กลับ' : '';
  if (!type) throw userError_('กรุณาเลือก มา หรือ กลับ');
  assertOpen_(b.type);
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
      const hm = time.slice(0, 5);
      const status = type === 'มา' ? (hm > LATE_AFTER ? 'สาย' : 'ปกติ') : (hm < LEAVE_BEFORE ? 'กลับก่อนเวลา' : 'ปกติ');
      addRow_(T_LOG, { 'วันที่': date, 'เวลา': time, 'รหัส': who.id, 'ชื่อ-สกุล': who.title + who.name, 'สถาบัน': who.inst, 'ประเภท': type, 'สถานะ': status, 'ไฟล์รูป': file.getId() });
      return { date: date, time: time, type: type, status: status };
    });
  } catch (err) { file.setTrashed(true); throw err; }
}

/** ตรวจวันและเวลาเปิดที่เซิร์ฟเวอร์ แก้เวลาเครื่องหรือเรียกตรงก็ข้ามไม่ได้ */
function assertOpen_(type) {
  const s = settings_();
  if (!(s.force ? s.force.open : scheduled_(s))) throw userError_('ขณะนี้ระบบปิดรับลงเวลา');
  if (type === 'out' && !s.allowOut) throw userError_('ขณะนี้เปิดให้ลงเฉพาะเวลามา');
}

function settings_() {
  const saved = prop_('SETTINGS');
  const s = Object.assign({}, saved ? JSON.parse(saved) : DEFAULT_SETTINGS);
  if (s.force && s.force.date !== Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd')) delete s.force;   // ปุ่มเปิด/ปิดมีผลเฉพาะวันที่กด
  return s;
}

/** ตอนนี้อยู่ในวันและเวลาเปิดตามตารางหรือไม่ */
function scheduled_(s) {
  const now = new Date(), hm = Utilities.formatDate(now, TZ, 'HH:mm:ss').slice(0, 5);
  return s.enabled && s.dates.indexOf(Utilities.formatDate(now, TZ, 'yyyy-MM-dd')) >= 0 && hm >= s.open && hm < s.close;
}

/** ครูกดเปิดหรือปิดเดี๋ยวนี้ ถ้าตรงกับตารางอยู่แล้วให้กลับไปใช้ตาราง */
function toggle_(b) {
  return locked_(function () {
    const s = settings_(), open = b.open === true;
    delete s.force;
    if (open !== scheduled_(s)) s.force = { date: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), open: open };
    PropertiesService.getScriptProperties().setProperty('SETTINGS', JSON.stringify(s));
    return { now: Date.now(), settings: s };
  });
}

function assertNotLogged_(date, id, type) {
  const old = readLog_(date).filter(function (r) { return r.id === id && r.type === type; })[0];
  if (old) throw userError_('วันนี้ลงเวลา "' + type + '" ไปแล้ว เวลา ' + old.time.slice(0, 5) + ' น.');
}

/* ---------- ครู ---------- */
function day_(b) {
  const date = String(b.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw userError_('วันที่ไม่ถูกต้อง');
  autoSync_();
  const log = readLog_(date), leave = leaveOn_(date), byId = {};
  const rows = readPeople_().filter(function (x) {
    return x.active || log.some(function (r) { return r.id === x.id; });
  }).map(function (x) {
    return byId[x.id] = { id: x.id, name: x.title + x.name, inst: x.inst, major: x.major, mentor: x.mentor, self: x.self,
      leave: leaveFor_(leave, x.name), in: null, out: null };
  });
  log.forEach(function (r) {
    if (byId[r.id]) byId[r.id][r.type === 'มา' ? 'in' : 'out'] = { time: r.time.slice(0, 5), late: r.status === 'สาย', early: r.status === 'กลับก่อนเวลา', photo: r.file, edited: r.edited };
  });
  return { date: date, lateAfter: LATE_AFTER, leaveBefore: LEAVE_BEFORE, settings: settings_(), rows: rows };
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

function saveSettings_(b) {
  const s = b.settings || {}, hm = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!hm.test(s.open) || !hm.test(s.close) || s.open >= s.close) throw userError_('เวลาเปิดต้องมาก่อนเวลาปิด');
  const dates = (Array.isArray(s.dates) ? s.dates : []).filter(function (d, i, a) { return /^\d{4}-\d{2}-\d{2}$/.test(d) && a.indexOf(d) === i; }).sort().slice(0, 200);
  const out = { enabled: !!s.enabled, dates: dates, open: s.open, close: s.close, allowOut: !!s.allowOut };
  const force = settings_().force;
  if (force && !(force.open && !out.enabled)) out.force = force;   // คงปุ่มเปิด/ปิดของวันนี้ไว้ เว้นแต่ครูปิดทั้งระบบ
  PropertiesService.getScriptProperties().setProperty('SETTINGS', JSON.stringify(out));
  return { settings: out };
}

function edit_(b) {
  const type = { in: 'มา', out: 'กลับ' }[b.type], time = String(b.time || '');
  if (!type) throw userError_('กรุณาเลือก มา หรือ กลับ');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw userError_('เวลาไม่ถูกต้อง');
  const allowed = type === 'มา' ? ['ปกติ', 'สาย'] : ['ปกติ', 'กลับก่อนเวลา'];
  if (allowed.indexOf(b.status) < 0) throw userError_('สถานะไม่ถูกต้อง');
  return locked_(function () {
    const row = logRow_(b);
    if (row['ประเภท'] !== type) assertNotLogged_(b.date, String(row['รหัส']), type);
    Object.assign(row, { 'วันที่': b.date, 'เวลา': time + ':00', 'ประเภท': type, 'สถานะ': b.status,
      'ครูแก้ไขล่าสุด': Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd') });
    writeRows_(T_LOG, row._row, [row]);
    return {};
  });
}

/** ลบรายการลงเวลาและย้ายรูปลงถังขยะ Drive (กู้คืนได้ 30 วัน) */
function remove_(b) {
  return locked_(function () {
    const row = logRow_(b);
    sheet_(T_LOG).deleteRow(row._row);
    SpreadsheetApp.flush();
    try { DriveApp.getFileById(b.file).setTrashed(true); return { photo: true }; }
    catch (err) { console.error('ลบรูปไม่ได้: ' + err); return { photo: false }; }
  });
}

/** หาแถวจากวันที่และไฟล์รูป ซึ่งไม่ซ้ำกันในแต่ละรายการ */
function logRow_(b) {
  const row = table_(T_LOG).filter(function (r) { return b.file && r['ไฟล์รูป'] === b.file && ymd_(r['วันที่']) === b.date; })[0];
  if (!row) throw userError_('ไม่พบรายการนี้ อาจถูกลบไปแล้ว กรุณาโหลดใหม่');
  return row;
}

function auth_(code) {
  const real = prop_('TEACHER_CODE');
  if (!real || String(code || '') !== real) { Utilities.sleep(1500); throw userError_('รหัสครูไม่ถูกต้อง'); }
}

/* ---------- รายชื่อจากชีทต้นทาง ---------- */
function autoSync_() {
  const cache = CacheService.getScriptCache();
  if (cache.get('synced')) return;
  cache.put('synced', '1', SYNC_SECONDS);
  try { locked_(syncRoster_); } catch (err) { console.error('ซิงก์รายชื่อไม่ได้ ใช้รายชื่อเดิม: ' + err); }
}

/**
 * ปรับแท็บ "รายชื่อ" ให้ตรงกับชีทต้นทาง โดยคงรหัสเดิมไว้ บันทึกลงเวลาเก่าจึงไม่หลุด
 * คนที่ไม่มีในชีทต้นทางจะถูกซ่อน คนที่ลงทะเบียนเองหรือที่ครูเพิ่มเอง และคนที่ครูใส่ "ไม่" จะไม่ถูกแตะ
 */
function syncRoster_() {
  const src = readRoster_();
  if (src.length < 5) throw new Error('ชีทต้นทางมีรายชื่อน้อยผิดปกติ');
  const all = table_(T_PEOPLE), old = all.filter(function (r) { return r['รหัส']; }), used = {};
  const before = prop_('SYNCED_IDS');   // รหัสที่มาจากชีทต้นทางครั้งก่อน
  const take = function (test) {
    const r = old.filter(function (r) { return !used[r['รหัส']] && test(String(r['ชื่อ-สกุล'])); })[0];
    if (r) used[r['รหัส']] = true;
    return r;
  };
  src.forEach(function (x) { x.old = take(function (n) { return n === x.name; }); });      // ชื่อตรงกันก่อน
  src.forEach(function (x) { if (!x.old) x.old = take(function (n) { return similar_(n, x.name); }); });
  const rows = src.map(function (x) {
    const o = x.old || {};
    return Object.assign({}, o, { 'รหัส': o['รหัส'] || newId_(), 'คำนำหน้า': x.title, 'ชื่อ-สกุล': x.name, 'สถาบัน': x.inst,
      'ใช้งาน': o['ใช้งาน'] === 'ไม่' ? 'ไม่' : 'ใช่' });
  });
  const ids = rows.map(function (r) { return r['รหัส']; }).join(',');
  old.forEach(function (r) {
    if (used[r['รหัส']]) return;
    const fromSource = before === null ? r['ใช้งาน'] !== SELF : before.split(',').indexOf(String(r['รหัส'])) >= 0;
    if (fromSource && r['ใช้งาน'] !== 'ไม่') r['ใช้งาน'] = 'ไม่มีในชีทรายชื่อ';
    rows.push(r);
  });
  while (rows.length < all.length) rows.push({});
  writeRows_(T_PEOPLE, 2, rows);
  PropertiesService.getScriptProperties().setProperty('SYNCED_IDS', ids);
}

function readRoster_() {
  const seen = {};
  return SpreadsheetApp.openById(ROSTER_SHEET_ID).getSheetByName('รายชื่อ').getDataRange().getValues().slice(1).map(function (r) {
    const full = clean_(r[2], 100), t = /^(นางสาว|นาย|นาง)/.exec(full);
    return { title: t ? t[1] : '', name: bare_(full), inst: instName_(clean_(r[4], 200), clean_(r[0], 80)) };
  }).filter(function (x) { return x.name && !seen[x.name] && (seen[x.name] = true); });
}

/** ย่อหัวข้อรายงานให้อ่านง่ายบนมือถือ เช่น "ราชภัฏมหาสารคาม · ป.ตรี" */
function instName_(topic, group) {
  const short = function (u) { return u.replace('มหาวิทยาลัยราชภัฏ', 'ราชภัฏ').replace('มหาวิทยาลัย', 'ม.'); };
  let m;
  if ((m = /ปริญญา(ตรี|โท|เอก)\s+(มหาวิทยาลัย\S+)/.exec(topic))) return short(m[2]) + ' · ป.' + m[1];
  if ((m = /ฝึกงาน\s+สาขาวิชา(\S+)\s+(มหาวิทยาลัย\S+)/.exec(topic))) return short(m[2]) + ' · ฝึกงาน' + m[1];
  if ((m = /(ม\.\S.*)$/.exec(topic))) return m[1];
  return group;
}

/* ---------- การลาจากชีทใบลา ---------- */
function readSource_() {
  return SpreadsheetApp.openById(SOURCE_SHEET_ID).getSheetByName('LeaveRequests').getDataRange().getValues().slice(1);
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
  return table_(T_PEOPLE).filter(function (r) { return r['รหัส']; }).map(function (r) {
    const use = r['ใช้งาน'];
    return { id: String(r['รหัส']), title: r['คำนำหน้า'] || '', name: String(r['ชื่อ-สกุล']), inst: r['สถาบัน'] || '', major: r['สาขาวิชา'] || '',
      mentor: r['ครูพี่เลี้ยง'] || '', self: use === SELF, active: use === undefined || use === 'ใช่' || use === SELF };
  });
}
function activePeople_() { return readPeople_().filter(function (x) { return x.active; }); }
function readLog_(date) {
  return table_(T_LOG).filter(function (r) { return ymd_(r['วันที่']) === date; }).map(function (r) {
    return { time: String(r['เวลา']), id: String(r['รหัส']), type: r['ประเภท'], status: r['สถานะ'], file: r['ไฟล์รูป'], edited: !!r['ครูแก้ไขล่าสุด'] };
  });
}

/* อ่าน/เขียนตามชื่อหัวคอลัมน์ ครูจึงย้าย ลบ หรือเพิ่มคอลัมน์ในชีทได้ */
function head_(sh) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); }); }
function table_(name) {
  const v = sheet_(name).getDataRange().getValues(), head = v[0].map(function (h) { return String(h).trim(); });
  return v.slice(1).map(function (r, i) {
    const o = {};
    head.forEach(function (h, c) { if (h) o[h] = r[c]; });
    Object.defineProperty(o, '_row', { value: i + 2 });
    return o;
  });
}
function writeRows_(name, row, objs) {
  const need = name === T_PEOPLE ? ['รหัส', 'คำนำหน้า', 'ชื่อ-สกุล', 'สถาบัน', 'ใช้งาน'] : ['วันที่', 'เวลา', 'รหัส', 'ประเภท', 'สถานะ', 'ไฟล์รูป'];
  const sh = sheet_(name), head = head_(sh);
  need.concat(objs[0]['ครูแก้ไขล่าสุด'] ? ['ครูแก้ไขล่าสุด'] : []).forEach(function (h) {
    if (head.indexOf(h) < 0) { head.push(h); sh.getRange(1, head.length).setValue(h); }
  });
  sh.getRange(row, 1, objs.length, head.length).setNumberFormat('@').setValues(objs.map(function (o) {
    return head.map(function (h) { return o[h] === undefined ? '' : o[h]; });
  }));
  SpreadsheetApp.flush();
}
function addRow_(name, obj) { writeRows_(name, sheet_(name).getLastRow() + 1, [obj]); }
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
