const $ = s => document.querySelector(s);
function el(tag, text, onclick) {
  const e = document.createElement(tag); e.textContent = text || "";
  if (onclick) e.onclick = onclick; return e;
}
async function api(action, data = {}) {
  // ส่งเป็น text ธรรมดา เพื่อไม่ให้ติด CORS preflight ของ Apps Script
  const r = await fetch(API_URL, {method: "POST", body: JSON.stringify({...data, action})});
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d;
}
const label = x => `${x.name}: ${x.title}` + (x.status === "processing" ? " (AI กำลังแยกเสียง)" : x.status === "error" ? " (แยกเสียงไม่สำเร็จ)" : "");
