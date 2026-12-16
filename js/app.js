import { simpanKeFirebaseDanSheets } from "./storage.js";

document.addEventListener("DOMContentLoaded", () => {
  // 1. Daftarkan Service Worker PWA & auto-reload saat versi baru aktif
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").catch(() => {});
    });

    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
  }

  // 2. Toggle menu mobile
  const toggleBtn = document.getElementById("navToggle");
  const navMenu = document.getElementById("mainNav");

  if (toggleBtn && navMenu) {
    toggleBtn.addEventListener("click", () => {
      navMenu.classList.toggle("open");
    });
  }

  // 3. Tandai link navigasi aktif
  const currentPage = window.location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll("#mainNav a").forEach((link) => {
    if (link.getAttribute("href") === currentPage) {
      link.classList.add("active");
    }
  });

  // 4. Tombol Cetak / Simpan PDF
  const printBtn = document.getElementById("btnPrint");
  if (printBtn) {
    printBtn.addEventListener("click", () => window.print());
  }

  // 5. Muat data jadwal & nakes otomatis
  loadJadwalPuskesmas();
  loadNakesPuskesmas();

  // 6. Handler Form SKM
  const skmForm = document.getElementById("skmForm");
  if (skmForm) {
    skmForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitBtn = skmForm.querySelector('button[type="submit"]');
      const poli = document.getElementById("skmPoli").value;
      const nilai = document.getElementById("skmNilai").value;
      const saranEl = document.getElementById("skmSaran");
      const saran = saranEl ? (saranEl.value.trim().slice(0, 600) || "-") : "-";

      setButtonLoading(submitBtn, true, "Mengirim...");

      const hasil = await simpanKeFirebaseDanSheets("skm", { poli, nilai, saran });

      const statusBox = document.getElementById("skmStatus");
      statusBox.className = "alert alert-success";
      statusBox.style.display = "block";
      statusBox.innerHTML = `
        <strong>Terima kasih atas penilaian Anda!</strong><br>
        Unit Layanan: <b>${escapeHtml(poli)}</b> | Penilaian: <b>${escapeHtml(nilai)}</b><br>
        Status penyimpanan: ${formatStatusPenyimpanan(hasil)}.
      `;

      skmForm.reset();
      setButtonLoading(submitBtn, false, "Kirim Penilaian");
    });
  }

  // 7. Handler Form Pengaduan
  const aduanForm = document.getElementById("aduanForm");
  if (aduanForm) {
    aduanForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitBtn = aduanForm.querySelector('button[type="submit"]');
      const nama = (document.getElementById("aduanNama").value.trim().slice(0, 80)) || "Anonim";
      const kategori = document.getElementById("aduanKategori").value;
      const isi = document.getElementById("aduanIsi").value.trim().slice(0, 1200);

      setButtonLoading(submitBtn, true, "Mengirim...");

      const hasil = await simpanKeFirebaseDanSheets("pengaduan", { nama, kategori, isi });

      const statusBox = document.getElementById("aduanStatus");
      statusBox.className = "alert alert-success";
      statusBox.style.display = "block";
      statusBox.innerHTML = `
        <strong>Laporan / saran Anda telah dikirim.</strong><br>
        Kategori: <b>${escapeHtml(kategori)}</b><br>
        Status penyimpanan: ${formatStatusPenyimpanan(hasil)}.
      `;

      aduanForm.reset();
      setButtonLoading(submitBtn, false, "Kirim Pengaduan / Saran");
    });
  }
});

function setButtonLoading(btn, isLoading, text) {
  if (!btn) return;
  btn.disabled = isLoading;
  btn.textContent = text;
}

function formatStatusPenyimpanan(hasil) {
  const bagian = [];
  if (hasil.sheetsSent) bagian.push("Google Sheets & Notifikasi");
  if (hasil.firebaseSaved) bagian.push(`Firebase (ID: ${escapeHtml(hasil.firebaseId)})`);
  return bagian.length > 0 ? bagian.join(" + ") : "Terkirim";
}

async function loadJadwalPuskesmas() {
  const heroList = document.getElementById("heroJamList");
  const tableBody = document.getElementById("jadwalTableBody");
  const updatedEl = document.getElementById("jadwalUpdatedAt");

  if (!heroList && !tableBody) return;

  try {
    const res = await fetch("data/jadwal.json", { cache: "no-store" });
    if (!res.ok) throw new Error("Gagal memuat jadwal.json");
    const data = await res.json();

    if (heroList && Array.isArray(data.jam_operasional_ringkas)) {
      heroList.innerHTML = data.jam_operasional_ringkas
        .map((item) => `<li><span>${escapeHtml(item.hari)}</span><strong>${escapeHtml(item.jam)}</strong></li>`)
        .join("");
    }

    if (tableBody && Array.isArray(data.jadwal_layanan)) {
      tableBody.innerHTML = data.jadwal_layanan
        .map(
          (row) => `
          <tr>
            <td><strong>${escapeHtml(row.unit)}</strong></td>
            <td>${escapeHtml(row.hari)}</td>
            <td>${escapeHtml(row.jam)}</td>
            <td>${escapeHtml(row.keterangan)}</td>
          </tr>
        `
        )
        .join("");
    }

    if (updatedEl && data.terakhir_diperbarui) {
      updatedEl.textContent = `Terakhir diperbarui: ${data.terakhir_diperbarui} (${data.zona_waktu || "WITA"})`;
    }
  } catch (_) {
    // Jika dibuka tanpa web server lokal (file://), isi bawaan HTML tetap tampil
  }
}

async function loadNakesPuskesmas() {
  const kapusNamaEl = document.getElementById("kapusNama");
  const kapusJabatanEl = document.getElementById("kapusJabatan");
  const kapusCatatanEl = document.getElementById("kapusCatatan");
  const nakesGridEl = document.getElementById("nakesGrid");
  const nakesUpdatedEl = document.getElementById("nakesUpdatedAt");

  if (!kapusNamaEl && !nakesGridEl) return;

  try {
    const res = await fetch("data/nakes.json", { cache: "no-store" });
    if (!res.ok) throw new Error("Gagal memuat nakes.json");
    const data = await res.json();

    if (data.kepala_puskesmas) {
      if (kapusNamaEl && data.kepala_puskesmas.nama) {
        kapusNamaEl.textContent = data.kepala_puskesmas.nama;
      }
      if (kapusJabatanEl) {
        const jbt = data.kepala_puskesmas.jabatan || "Kepala UPTD Puskesmas Sampanahan";
        const inst = data.kepala_puskesmas.instansi || "Dinas Kesehatan Kabupaten Kotabaru";
        kapusJabatanEl.textContent = `${jbt} — ${inst}`;
      }
      if (kapusCatatanEl && data.kepala_puskesmas.catatan) {
        kapusCatatanEl.textContent = data.kepala_puskesmas.catatan;
      }
    }

    if (nakesGridEl && Array.isArray(data.kelompok_nakes)) {
      nakesGridEl.innerHTML = data.kelompok_nakes
        .map(
          (item) => `
          <div class="card">
            <span class="badge badge-soft">${escapeHtml(item.profesi)}</span>
            <h3>${escapeHtml(item.profesi)}</h3>
            <p>${escapeHtml(item.peran)}</p>
          </div>
        `
        )
        .join("");
    }

    if (nakesUpdatedEl && data.terakhir_diperbarui) {
      nakesUpdatedEl.textContent = `Terakhir diperbarui: ${data.terakhir_diperbarui}. Informasi disusun berdasarkan kelompok profesi/unit pelayanan.`;
    }
  } catch (_) {
    // Jika dibuka tanpa web server lokal (file://), isi bawaan HTML tetap tampil
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[m]));
}
