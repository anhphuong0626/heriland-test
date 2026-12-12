/* HeriLand MV-13 - Hàm tính số liệu Dashboard từ sổ SuKien.
 * Chạy được trong trình duyệt (GitHub Pages), Apps Script (V8) và Node. Không đụng DOM, không gọi mạng.
 * Đầu vào: rows = mảng dòng SuKien, mỗi dòng là object với 9 cột:
 *   thoiDiem, maPhien, bietDanh, maBo, chang, loaiSuKien, luaChon, loaiThe, chiTiet
 * BẢN CHƠI TỰ DO: bé quét chặng nào cũng được, không cần theo thứ tự 1->2->3->4.
 */
(function (root) {
  var TRAN_GIAY = 120;      // MV-06 mục 4.1: mỗi lần mở thẻ cộng tối đa 120 giây
  var DUNG_SAI_GIAY = 5;    // giây xem không được vượt quá giờ thực trôi qua + 5 giây (lọc dòng đóng bị ghi trùng)
  var CAU_MOI_CHANG = 2;    // mỗi chặng 2 câu (khớp CONFIG.Q_PER_CHANG của app)

  function toMs(t) { return (t instanceof Date) ? t.getTime() : new Date(String(t).replace(' ', 'T')).getTime(); }

  function parseChiTiet(s) {            // "a=1,b=2" -> {a:"1", b:"2"}
    var o = {}; if (!s) return o;
    String(s).split(',').forEach(function (kv) {
      var i = kv.indexOf('='); if (i > 0) o[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
    });
    return o;
  }

  function chuanHoa(rows) {
    return rows.map(function (r, i) {
      var c = (r.chang === '' || r.chang == null) ? null : Number(r.chang);
      return { i: i, ms: toMs(r.thoiDiem), phien: r.maPhien, ten: r.bietDanh, chang: isNaN(c) ? null : c,
               loai: r.loaiSuKien, the: r.loaiThe || null, ct: parseChiTiet(r.chiTiet) };
    }).filter(function (e) { return !isNaN(e.ms); })
      .sort(function (a, b) { return a.ms - b.ms || a.i - b.i; });
  }

  // Chọn phiên mới nhất của một biệt danh có ít nhất một lần quét.
  function chonPhienMoiNhat(rows, bietDanh) {
    var ev = chuanHoa(rows).filter(function (e) { return e.ten === bietDanh && e.loai === 'scan'; });
    return ev.length ? ev[ev.length - 1].phien : null;
  }

  function tinhDashboard(rows, maPhien, opt) {
    opt = opt || {};
    var nutCTA = opt.nutCTA || 'bo2';
    var ev = chuanHoa(rows).filter(function (e) { return e.phien === maPhien; });

    // 1) Giờ quét đầu tiên của từng chặng (chơi tự do: chặng nào quét trước cũng hợp lệ)
    var quetDau = {};                       // {1: ms, 2: ms, ...}
    ev.forEach(function (e) {
      if (e.loai !== 'scan' || !e.chang || e.chang < 1 || e.chang > 4 || quetDau[e.chang]) return;
      quetDau[e.chang] = e.ms;
    });

    // 1b) Chặng hoàn thành = đã trả lời đủ số câu của chặng đó (không phụ thuộc thứ tự)
    var cauDaTraLoi = {};                   // {chang: {cau: true}}
    ev.forEach(function (e) {
      if (e.loai !== 'choice' || !e.chang || e.chang < 1 || e.chang > 4) return;
      var cau = e.ct.cau != null ? 'c' + e.ct.cau : 'i' + e.i;
      (cauDaTraLoi[e.chang] = cauDaTraLoi[e.chang] || {})[cau] = true;
    });
    var changXong = [];
    for (var c = 1; c <= 4; c++) if (cauDaTraLoi[c] && Object.keys(cauDaTraLoi[c]).length >= CAU_MOI_CHANG) changXong.push(c);
    var tienDo = changXong.length;

    // 2) Thời gian xem thẻ: ghép mỗi card_open/total_open với card_close kế tiếp cùng thẻ
    var cho = {}, giay = { chang1: 0, chang2: 0, chang3: 0, chang4: 0, tong: 0 }, luot = {}, thieuClose = 0, boDong = 0;
    ev.forEach(function (e) {
      if (e.loai === 'card_open' || e.loai === 'total_open') {
        var k = e.the || (e.chang ? 'chang' + e.chang : 'tong');
        if (cho[k] != null) {
          if (e.ms - cho[k] <= 3000) return;  // app và track.js cùng ghi một lần mở: bỏ dòng trùng
          thieuClose++;                       // mở mà chưa thấy đóng
        }
        cho[k] = e.ms;
      } else if (e.loai === 'card_close') {
        var k2 = e.the || (e.chang ? 'chang' + e.chang : 'tong');
        if (cho[k2] == null) { boDong++; return; }          // đóng không có mở: dòng trùng
        var troiQua = (e.ms - cho[k2]) / 1000;
        var s = parseFloat(e.ct.giayXem != null ? e.ct.giayXem : e.ct.giay);   // hỗ trợ cả 2 định dạng sổ
        if (isNaN(s)) s = troiQua;
        if (s > troiQua + DUNG_SAI_GIAY) { boDong++; return; } // giây vượt giờ thực: dòng đóng bị ghi trùng
        giay[k2] = (giay[k2] || 0) + Math.min(s, TRAN_GIAY);
        luot[k2] = (luot[k2] || 0) + 1;
        delete cho[k2];
      }
    });
    Object.keys(cho).forEach(function () { thieuClose++; });
    var tongChang = giay.chang1 + giay.chang2 + giay.chang3 + giay.chang4;

    // 3) Khoảng cách giữa các lần quét: xếp các chặng đã quét theo giờ quét thật, lấy khoảng cách giữa hai chặng liền kề
    var thuTuQuet = Object.keys(quetDau).map(Number).sort(function (a, b) { return quetDau[a] - quetDau[b] || a - b; });
    var khoangCach = [];
    for (var j = 1; j < thuTuQuet.length; j++) {
      khoangCach.push({ tu: thuTuQuet[j - 1], chang: thuTuQuet[j], den: thuTuQuet[j], giay: (quetDau[thuTuQuet[j]] - quetDau[thuTuQuet[j - 1]]) / 1000 });
    }

    // 4) Lượt bấm CTA gợi ý chủ đề (chỉ nút của Dashboard, bỏ các nút của luồng bé)
    var luotCTA = ev.filter(function (e) { return e.loai === 'cta_click' && (e.ct.nut === nutCTA || e.ct.chuDe === nutCTA); }).length;   // track.js ghi chuDe=bo2, app ghi nut=...

    return { maPhien: maPhien, tienDo: tienDo, changXong: changXong, tongChang: 4, giayTheoThe: giay, tongGiayChang: tongChang,
             tongGiayToanBo: tongChang + giay.tong, khoangCach: khoangCach,
             luotCTA: luotCTA, ghiChu: { thieuClose: thieuClose, dongTrungBoQua: boDong } };
  }

  function dinhDang(giay) {                       // 195 -> "3 phút 15 giây"
    giay = Math.round(giay); var p = Math.floor(giay / 60), s = giay % 60;
    return (p ? p + ' phút ' : '') + (s < 10 && p ? '0' + s : s) + ' giây';
  }

  var api = { tinhDashboard: tinhDashboard, chonPhienMoiNhat: chonPhienMoiNhat, dinhDang: dinhDang, parseChiTiet: parseChiTiet };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HLDashboard = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
