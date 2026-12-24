let player, ready = false, started = false, cur = null, busy = false;
let ctx, mic, ref, stats;
const music = $("#music"), vocals = $("#vocals");
let pin = "";
new QRCode($("#qr"), {text: new URL("join.html", location.href).href, width: 200, height: 200});

window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player("yt", {width: "100%", height: "100%", playerVars: {rel: 0, playsinline: 1},
    events: {
      onReady: () => ready = true,
      onStateChange: e => { if (e.data === YT.PlayerState.ENDED && cur?.type === "yt") finish(); },
      onError: () => { if (cur?.type === "yt") cover("เล่นคลิปนี้ไม่ได้", "เจ้าของคลิปอาจปิดการฝัง กำลังข้าม"), setTimeout(() => next(cur?.id), 4000); }
    }});
};

function cover(big, sub) { $("#cover").hidden = false; $("#big").textContent = big; $("#sub").textContent = sub || ""; }

$("#start").onclick = async () => {
  pin = $("#pin").value;
  try { await api("check", {pin}); } catch (e) { return alert(e.message); }
  $("#pin").hidden = true;
  ctx = new AudioContext();
  // แยกตัววิเคราะห์เสียงต้นฉบับ: ปรับความดังเสียงร้องนำได้โดยไม่กระทบคะแนน
  ref = ctx.createAnalyser(); ref.fftSize = 2048;
  const src = ctx.createMediaElementSource(vocals), gain = ctx.createGain();
  gain.gain.value = 0; src.connect(ref); src.connect(gain).connect(ctx.destination);
  $("#guide").oninput = e => gain.gain.value = +e.target.value;
  try {
    const s = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true}});
    mic = ctx.createAnalyser(); mic.fftSize = 2048;
    ctx.createMediaStreamSource(s).connect(mic);
  } catch { alert("เปิดไมค์ไม่ได้ จะร้องได้แต่ไม่มีคะแนน"); }
  started = true; $("#start").hidden = true; cover("พร้อมแล้ว", "สแกน QR เพื่อจองคิว");
};

// หาความถี่เสียงด้วย autocorrelation คืนค่าเป็นหมายเลขโน้ต MIDI หรือ null
function pitch(an) {
  const b = new Float32Array(an.fftSize); an.getFloatTimeDomainData(b);
  if (Math.sqrt(b.reduce((s, v) => s + v * v, 0) / b.length) < 0.015) return null;
  const min = Math.floor(ctx.sampleRate / 1000), max = Math.floor(ctx.sampleRate / 80), c = [];
  let top = 0;
  for (let lag = min; lag <= max; lag++) {
    let x = 0, e = 0;
    for (let i = 0; i < 1024; i++) { x += b[i] * b[i + lag]; e += b[i] ** 2 + b[i + lag] ** 2; }
    c[lag] = 2 * x / (e || 1); top = Math.max(top, c[lag]);
  }
  if (top < 0.6) return null;
  let lag = min + 1;
  while (lag < max && !(c[lag] > 0.9 * top && c[lag] >= c[lag - 1] && c[lag] >= c[lag + 1])) lag++;
  return 69 + 12 * Math.log2(ctx.sampleRate / lag / 440);
}

const playing = () => cur?.type === "file" ? !music.paused : player?.getPlayerState?.() === 1;

setInterval(() => {
  if (!mic || !cur || !playing()) return;
  const m = pitch(mic), r = cur.type === "file" ? pitch(ref) : null;
  stats.total++;
  if (m !== null) {
    stats.voiced++;
    if (stats.last !== null && Math.abs(m - stats.last) < 1) stats.stable++;
  }
  stats.last = m;
  if (r !== null) {
    stats.ref++;
    if (m !== null) { const d = ((m - r) % 12 + 12) % 12; if (Math.min(d, 12 - d) <= 1) stats.hit++; }
  }
  if (cur.type === "file" && Math.abs(music.currentTime - vocals.currentTime) > 0.15) vocals.currentTime = music.currentTime;
}, 100);

function score() {
  if (!mic || stats.total < 100) return null;          // ร้องน้อยกว่า ~10 วินาที ไม่ให้คะแนน
  if (cur.type === "file" && stats.ref > 50) return Math.round(100 * Math.min(1, stats.hit / stats.ref / 0.8));
  const sing = Math.min(1, stats.voiced / stats.total / 0.5);
  const steady = stats.voiced ? Math.min(1, stats.stable / stats.voiced / 0.7) : 0;
  return Math.round(100 * sing * (0.5 + 0.5 * steady));
}

function stop() { player?.stopVideo?.(); music.pause(); vocals.pause(); }

async function next(id, score) {
  if (id === "local") return play(null);
  if (busy) return; busy = true;
  try { await api("next", {id, score, pin}); } catch (e) { console.warn(e); } finally { busy = false; }
  poll();
}

let ending = false;
function finish() {
  if (ending) return; ending = true;
  const s = score(), id = cur.id;
  stop(); cover(s === null ? "จบเพลง" : s + " คะแนน", cur.name);
  setTimeout(async () => { await next(id, s ?? undefined); ending = false; }, 6000);
}
music.onended = () => cur?.type === "file" && finish();

function play(x) {
  stop(); cur = x; stats = {total: 0, voiced: 0, stable: 0, ref: 0, hit: 0, last: null};
  $("#guideBox").hidden = x?.type !== "file";
  $("#now").textContent = x ? label(x) : "";
  if (!x) return cover("พร้อมแล้ว", "สแกน QR เพื่อจองคิว");
  cover(x.name, "เตรียมตัว: " + x.title);
  setTimeout(() => {
    if (cur?.id !== x.id) return;
    $("#cover").hidden = x.type === "yt";
    if (x.type === "yt") player.loadVideoById(x.video);
    else { cover(x.title, x.name + " กำลังร้อง"); music.src = x.music; vocals.src = x.vocals; music.play(); vocals.play(); }
  }, 4000);
}

$("#pause").onclick = () => {
  if (!cur) return;
  if (cur.type === "file") music.paused ? (music.play(), vocals.play()) : (music.pause(), vocals.pause());
  else playing() ? player.pauseVideo() : player.playVideo();
};
$("#skip").onclick = () => cur && next(cur.id);

$("#local").onchange = e => {
  const files = [...e.target.files], m = files.find(f => /no_vocals/i.test(f.name)), v = files.find(f => /^vocals/i.test(f.name));
  e.target.value = "";
  if (!started) return alert("กดเริ่มระบบก่อน");
  if (cur) return alert("รอเพลงปัจจุบันจบก่อน");
  if (!m || !v) return alert("เลือก vocals.mp3 และ no_vocals.mp3 พร้อมกัน");
  play({id: "local", type: "file", name: prompt("ชื่อผู้ร้อง") || "ผู้ร้อง", title: "เพลงจากไฟล์",
    music: URL.createObjectURL(m), vocals: URL.createObjectURL(v)});
};

let polling = false;
async function poll() {
  if (polling) return; polling = true;
  try {
    const s = await api("state");
    $("#queue").replaceChildren(...s.queue.map(x => el("li", label(x))));
    $("#scores").replaceChildren(...s.scores.map(x => el("li", `${x.name} ${x.score} คะแนน`)));
    if (!started || !ready || cur?.id === "local" || ending) return;
    if (s.current?.id !== cur?.id) play(s.current);
    else if (!cur && s.queue.length) setTimeout(() => next());
  } catch (e) { console.warn(e); } finally { polling = false; }
}
poll(); setInterval(poll, 5000);
