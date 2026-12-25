// วาง URL ของ Apps Script Web App (ลงท้ายด้วย /exec) ระหว่างเครื่องหมายคำพูด
window.API_URL = 'https://script.google.com/macros/s/AKfycbx-OKbyjqeUKX-3iqL0TagmxLId_UJLWcSR7QoZoSruamJB6PsFAyF3QVo3u4-VxlUZ/exec';

window.api = async function (action, data) {
  if (!window.API_URL) throw new Error('ยังไม่ได้เชื่อมต่อระบบหลังบ้าน (config.js)');
  let res;
  try {
    // ใช้ text/plain เพื่อไม่ให้เบราว์เซอร์ส่ง preflight ซึ่ง Apps Script ไม่รองรับ
    res = await fetch(window.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, ...data }) });
    res = await res.json();
  } catch (e) { throw new Error('เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่'); }
  if (!res.ok) throw new Error(res.error);
  return res;
};

// สถานะเปิดปิด ณ เวลา ms: ปุ่มเปิด/ปิดของครู (force) มีผลเหนือตารางเฉพาะวันที่กด
window.openState = function (s, ms) {
  const [date, hm] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms)).split(' ');
  const force = s.force && s.force.date === date ? s.force.open : null;
  const plan = s.enabled && s.dates.includes(date) && hm >= s.open && hm < s.close;   // ตามตาราง
  return { date, hm, force, plan, open: force === null ? plan : force };
};
