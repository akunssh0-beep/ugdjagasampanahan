const TIMEZONE_PUSKESMAS = "Asia/Makassar"; // WITA
const NAMA_PUSKESMAS = "UPTD Puskesmas Sampanahan";

const SKOR_KEPUASAN = {
  "Sangat Puas": 4,
  "Puas": 3,
  "Cukup Puas": 2,
  "Kurang Puas": 1
};

const NAMA_BULAN_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const payload = JSON.parse(rawBody);
    const tipe = payload.tipe === "pengaduan" ? "PENGADUAN" : "SKM";
    const waktuStr = Utilities.formatDate(new Date(), TIMEZONE_PUSKESMAS, "yyyy-MM-dd HH:mm:ss");

    if (tipe === "SKM") {
      const sheetSkm = getOrCreateSheet_(ss, "SKM", [
        "Waktu (WITA)",
        "Unit Layanan",
        "Kepuasan",
        "Skor",
        "Saran",
        "ID Firebase"
      ]);

      const kepuasan = String(payload.nilai || "").trim();
      const skor = SKOR_KEPUASAN[kepuasan] || 0;
      const poli = String(payload.poli || "-").trim();
      const saran = String(payload.saran || "-").trim() || "-";
      const firebaseId = String(payload.firebaseId || "-").trim() || "-";

      sheetSkm.appendRow([waktuStr, poli, kepuasan, skor, saran, firebaseId]);
      updateSemuaRekapSkm_(ss);

      kirimNotifikasiFonnte_(
        `*SKM BARU — ${NAMA_PUSKESMAS.toUpperCase()}*\n` +
        `Waktu: ${waktuStr} WITA\n` +
        `Unit: ${poli}\n` +
        `Kepuasan: ${kepuasan}\n` +
        `Saran: ${saran}`
      );
    } else {
      const sheetAduan = getOrCreateSheet_(ss, "PENGADUAN", [
        "Waktu (WITA)",
        "Nama Pelapor",
        "Kategori",
        "Isi Pengaduan",
        "Status",
        "ID Firebase"
      ]);

      const nama = String(payload.nama || "Anonim").trim() || "Anonim";
      const kategori = String(payload.kategori || "Lainnya").trim();
      const isi = String(payload.isi || "-").trim();
      const firebaseId = String(payload.firebaseId || "-").trim() || "-";

      sheetAduan.appendRow([waktuStr, nama, kategori, isi, "Baru Masuk", firebaseId]);
      updateSemuaRekapPengaduan_(ss);

      kirimNotifikasiFonnte_(
        `*PENGADUAN / SARAN BARU — ${NAMA_PUSKESMAS.toUpperCase()}*\n` +
        `Waktu: ${waktuStr} WITA\n` +
        `Pelapor: ${nama}\n` +
        `Kategori: ${kategori}\n` +
        `Isi:\n${isi}`
      );
    }

    return ContentService
      .createTextOutput(JSON.stringify({ status: "ok", tipe: tipe }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: "error", message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function rekapSemuaOtomatis() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  updateSemuaRekapSkm_(ss);
  updateSemuaRekapPengaduan_(ss);
}

function updateSemuaRekapSkm_(ss) {
  const sheetSkm = ss.getSheetByName("SKM");
  const mapUnit = {};
  const mapBulan = {};
  const mapSemester = {};

  let totalResponden = 0;
  let totalSkor = 0;

  if (sheetSkm && sheetSkm.getLastRow() > 1) {
    const rows = sheetSkm.getRange(2, 1, sheetSkm.getLastRow() - 1, 6).getValues();
    rows.forEach((r) => {
      const parsedDate = parseWaktuRow_(r[0]);
      const unit = String(r[1] || "Tidak Diketahui").trim();
      const kepuasan = String(r[2] || "").trim();
      const skor = Number(r[3]) || SKOR_KEPUASAN[kepuasan] || 0;

      accumulateSkm_(mapUnit, unit, kepuasan, skor);

      if (parsedDate) {
        const tahun = parsedDate.getFullYear();
        const bulanIdx = parsedDate.getMonth();
        const bulanKey = `${tahun}-${String(bulanIdx + 1).padStart(2, "0")}`;
        const semKey = bulanIdx < 6 ? `${tahun}-S1` : `${tahun}-S2`;

        accumulateSkm_(mapBulan, bulanKey, kepuasan, skor);
        accumulateSkm_(mapSemester, semKey, kepuasan, skor);
      }

      totalResponden += 1;
      totalSkor += skor;
    });
  }

  writeRekapSkmTable_(ss, "REKAP_SKM", "Unit Layanan", Object.keys(mapUnit).sort(), mapUnit, (k) => k, totalResponden, totalSkor);
  writeRekapSkmTable_(ss, "REKAP_SKM_BULANAN", "Bulan / Periode", Object.keys(mapBulan).sort(), mapBulan, formatLabelBulan_, totalResponden, totalSkor);
  writeRekapSkmTable_(ss, "REKAP_SKM_SEMESTER", "Periode Semester", Object.keys(mapSemester).sort(), mapSemester, formatLabelSemester_, totalResponden, totalSkor);
}

function accumulateSkm_(mapObj, key, kepuasan, skor) {
  if (!mapObj[key]) {
    mapObj[key] = { count: 0, sp: 0, p: 0, cp: 0, kp: 0, sumSkor: 0 };
  }
  mapObj[key].count += 1;
  mapObj[key].sumSkor += skor;
  if (kepuasan === "Sangat Puas") mapObj[key].sp += 1;
  else if (kepuasan === "Puas") mapObj[key].p += 1;
  else if (kepuasan === "Cukup Puas") mapObj[key].cp += 1;
  else if (kepuasan === "Kurang Puas") mapObj[key].kp += 1;
}

function writeRekapSkmTable_(ss, sheetName, col1Header, sortedKeys, mapData, labelFormatter, totalResp, totalSkor) {
  const sheet = getOrCreateSheet_(ss, sheetName, [
    col1Header, "Jumlah Responden", "Sangat Puas (4)", "Puas (3)", "Cukup Puas (2)", "Kurang Puas (1)",
    "Rata-rata Skor", "Nilai IKM", "Mutu Pelayanan"
  ]);

  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 9).clearContent();
  }

  const outputRows = sortedKeys.map((k) => {
    const d = mapData[k];
    const avg = d.count > 0 ? d.sumSkor / d.count : 0;
    const ikm = (avg / 4) * 100;
    return [labelFormatter(k), d.count, d.sp, d.p, d.cp, d.kp, Number(avg.toFixed(2)), Number(ikm.toFixed(2)), kategoriMutuIkm_(ikm, d.count)];
  });

  const totalAvg = totalResp > 0 ? totalSkor / totalResp : 0;
  const totalIkm = (totalAvg / 4) * 100;
  outputRows.push(["TOTAL / KESELURUHAN", totalResp, "", "", "", "", Number(totalAvg.toFixed(2)), Number(totalIkm.toFixed(2)), kategoriMutuIkm_(totalIkm, totalResp)]);

  const waktuRekap = Utilities.formatDate(new Date(), TIMEZONE_PUSKESMAS, "dd/MM/yyyy HH:mm:ss");
  outputRows.push(["Terakhir Direkap (WITA)", waktuRekap, "", "", "", "", "", "", ""]);

  sheet.getRange(2, 1, outputRows.length, 9).setValues(outputRows);
  formatHeaderAndBoldLastRows_(sheet, outputRows.length);
}

function kategoriMutuIkm_(ikm, count) {
  if (!count || count === 0) return "-";
  if (ikm >= 88.31) return "A (Sangat Baik)";
  if (ikm >= 76.61) return "B (Baik)";
  if (ikm >= 65.00) return "C (Kurang Baik)";
  return "D (Tidak Baik)";
}

function updateSemuaRekapPengaduan_(ss) {
  const sheetAduan = ss.getSheetByName("PENGADUAN");
  const mapKat = {};
  const mapBulan = {};

  let totalLaporan = 0;
  let totalBaru = 0;
  let totalSelesai = 0;

  if (sheetAduan && sheetAduan.getLastRow() > 1) {
    const rows = sheetAduan.getRange(2, 1, sheetAduan.getLastRow() - 1, 6).getValues();
    rows.forEach((r) => {
      const parsedDate = parseWaktuRow_(r[0]);
      const kat = String(r[2] || "Lainnya").trim();
      const status = String(r[4] || "Baru Masuk").trim().toLowerCase();
      const isSelesai = status.includes("selesai") || status.includes("proses") || status.includes("tindak");

      accumulateAduan_(mapKat, kat, isSelesai);
      if (parsedDate) {
        const bulanKey = `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, "0")}`;
        accumulateAduan_(mapBulan, bulanKey, isSelesai);
      }

      totalLaporan += 1;
      if (isSelesai) totalSelesai += 1;
      else totalBaru += 1;
    });
  }

  writeRekapAduanTable_(ss, "REKAP_PENGADUAN", "Kategori Pengaduan / Saran", Object.keys(mapKat).sort(), mapKat, (k) => k, totalLaporan, totalBaru, totalSelesai);
  writeRekapAduanTable_(ss, "REKAP_ADUAN_BULANAN", "Bulan / Periode", Object.keys(mapBulan).sort(), mapBulan, formatLabelBulan_, totalLaporan, totalBaru, totalSelesai);
}

function accumulateAduan_(mapObj, key, isSelesai) {
  if (!mapObj[key]) mapObj[key] = { total: 0, baru: 0, selesai: 0 };
  mapObj[key].total += 1;
  if (isSelesai) mapObj[key].selesai += 1;
  else mapObj[key].baru += 1;
}

function writeRekapAduanTable_(ss, sheetName, col1Header, sortedKeys, mapData, labelFormatter, totLap, totBaru, totSel) {
  const sheet = getOrCreateSheet_(ss, sheetName, [col1Header, "Jumlah Laporan", "Baru Masuk", "Diproses / Selesai"]);
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).clearContent();
  }

  const outputRows = sortedKeys.map((k) => [labelFormatter(k), mapData[k].total, mapData[k].baru, mapData[k].selesai]);
  outputRows.push(["TOTAL LAPORAN", totLap, totBaru, totSel]);

  const waktuRekap = Utilities.formatDate(new Date(), TIMEZONE_PUSKESMAS, "dd/MM/yyyy HH:mm:ss");
  outputRows.push(["Terakhir Direkap (WITA)", waktuRekap, "", ""]);

  sheet.getRange(2, 1, outputRows.length, 4).setValues(outputRows);
  formatHeaderAndBoldLastRows_(sheet, outputRows.length);
}

function parseWaktuRow_(val) {
  if (val instanceof Date && !isNaN(val.getTime())) return val;
  const str = String(val || "").trim();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const fallback = new Date(str);
  return isNaN(fallback.getTime()) ? null : fallback;
}

function formatLabelBulan_(yyyyMm) {
  const parts = yyyyMm.split("-");
  if (parts.length !== 2) return yyyyMm;
  const idx = Number(parts[1]) - 1;
  return `${NAMA_BULAN_ID[idx] || parts[1]} ${parts[0]}`;
}

function formatLabelSemester_(yyyySem) {
  const parts = yyyySem.split("-");
  if (parts.length !== 2) return yyyySem;
  const ket = parts[1] === "S1" ? "Semester I (Jan – Jun)" : "Semester II (Jul – Des)";
  return `${ket} ${parts[0]}`;
}

function kirimNotifikasiFonnte_(pesan) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty("FONNTE_TOKEN");
  const target = props.getProperty("WA_TARGET");
  if (!token || !target) return;

  UrlFetchApp.fetch("https://api.fonnte.com/send", {
    method: "post",
    headers: { "Authorization": token },
    payload: { "target": target, "message": pesan, "countryCode": "62" },
    muteHttpExceptions: true
  });
}

function getOrCreateSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0 && headers && headers.length > 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }
  return sheet;
}

function formatHeaderAndBoldLastRows_(sheet, totalOutputRows) {
  const lastCol = sheet.getLastColumn();
  sheet.getRange(1, 1, 1, lastCol).setFontWeight("bold");
  if (totalOutputRows >= 2) {
    sheet.getRange(totalOutputRows, 1, 2, lastCol).setFontWeight("bold");
  }
}

function pasangTriggerRekapOtomatis() {
  ScriptApp.getProjectTriggers().forEach((t) => {
    if (t.getHandlerFunction() === "rekapSemuaOtomatis") {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger("rekapSemuaOtomatis")
    .timeBased()
    .everyHours(1)
    .create();
}
