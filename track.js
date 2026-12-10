// track.js - MV-12: ghi su kien tu app (GitHub Pages) vao so SuKien qua Apps Script.
// CACH DUNG: dat file nay cung thu muc voi index.html, them <script src="track.js"></script>
// TRUOC doan script cua app. Chi can sua DUNG 1 dong: API_URL.

const API_URL = 'https://script.google.com/macros/s/AKfycbym7vBE_OYxa2KNWcq5BMXsNYRK--nL-IefqBQenAlWBykd9huUWxb_lEG7_qX4YBTE/exec';   // vi du https://script.google.com/macros/s/AKfy.../exec
const T_MAX_XEM_THE = 120; // giay, tran thoi gian xem moi lan mo the (MV-06 muc 4.1)

const Track = (() => {
  let ctx = {};          // {maPhien, bietDanh, maBo}
  let the = null;        // the dang mo: {chang, loaiThe, ms, tu}
  const queue = [];      // hang doi gui theo thu tu
  let sending = false;

  const now = () => performance.now();
  const hienThi = () => document.visibilityState === 'visible';

  // Goi 1 lan sau khi be nhap biet danh
  function init(bietDanh, maBo = 'K01') {
    const maPhien = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    ctx = { maPhien, bietDanh, maBo };
  }

  // KHONG dat header Content-Type (tranh loi CORS preflight voi Apps Script)
  const post = (body) =>
    fetch(API_URL, { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());

  async function flush() {
    if (sending) return;
    sending = true;
    try {
      while (queue.length) {
        const r = await post(queue[0]).catch(() => null);
        if (!r) break;                 // mat mang: giu lai, thu lai sau
        queue.shift();
        if (!r.ok) console.warn('Ghi su kien loi:', r.loi);
      }
    } finally { sending = false; }
  }
  addEventListener('online', flush);

  function ghi(extra) { queue.push({ action: 'ghiSuKien', ...ctx, ...extra }); flush(); }

  // ----- do thoi gian xem the: tam dung khi tab/man hinh bi an -----
  document.addEventListener('visibilitychange', () => {
    if (!the) return;
    if (!hienThi()) { if (the.tu != null) { the.ms += now() - the.tu; the.tu = null; } }
    else the.tu = now();
  });

  function moThe(loaiSuKien, chang, loaiThe) {
    the = { chang, loaiThe, ms: 0, tu: hienThi() ? now() : null };
    const ev = { loaiSuKien, loaiThe };
    if (chang) ev.chang = chang;       // the tong khong co chang
    ghi(ev);
  }

  function dongThe(beacon = false) {
    if (!the) return;
    if (the.tu != null) the.ms += now() - the.tu;
    const gh = Math.round(the.ms / 1000);          // giay hien thi that
    const xem = Math.min(gh, T_MAX_XEM_THE);       // giay xem = min(hien thi, 120)
    const ev = { action: 'ghiSuKien', ...ctx, loaiSuKien: 'card_close',
                 loaiThe: the.loaiThe, chiTiet: `giayXem=${xem},giayHienThi=${gh}` };
    if (the.chang) ev.chang = the.chang;
    the = null;
    if (beacon && navigator.sendBeacon) navigator.sendBeacon(API_URL, JSON.stringify(ev));
    else { queue.push(ev); flush(); }
  }
  addEventListener('pagehide', () => dongThe(true)); // be thoat dot ngot: gui co gang het suc

  return {
    init,
    scan:       (chang, trangThai) => ghi({ loaiSuKien: 'scan', chang, chiTiet: 'trangThai=' + trangThai }), // hople | lai | saithutu
    moTheChang: (chang) => moThe('card_open', chang, 'chang' + chang),
    dongThe,
    chon:       (chang, luaChon) => ghi({ loaiSuKien: 'choice', chang, luaChon }),                           // 'A'|'B'|'C'|'D'
    moTheTong:  () => moThe('total_open', null, 'tong'),
    cta:        (chuDe) => ghi({ loaiSuKien: 'cta_click', chiTiet: 'chuDe=' + chuDe }),
    dongY:      (quyenAI, quyenGoiY) => post({ action: 'luuDongY', bietDanh: ctx.bietDanh,
                  maPhien: ctx.maPhien, quyenAI, quyenGoiY })   // 'Bat' hoac 'Tat', khong dau
  };
})();
