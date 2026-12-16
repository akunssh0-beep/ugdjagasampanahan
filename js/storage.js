import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAxw2OLpwE6pR4Piu-vvY-AWEIx3j0Gndk",
  authDomain: "webpkm-97925.firebaseapp.com",
  projectId: "webpkm-97925",
  storageBucket: "webpkm-97925.firebasestorage.app",
  messagingSenderId: "243755841139",
  appId: "1:243755841139:web:511ab2c6e0457f07b45c06"
};

const GS_WEBAPP_URL =
  "https://script.google.com/macros/s/AKfycbw_HjzKzWZtS0tZmHDJM-ln1fCgK2bW6_RMjYyp_RewqvpmMIZrTqxQ4C6vVi46tDbgww/exec";

let db = null;
try {
  const app = initializeApp(firebaseConfig);
  db = getFirestore(app);
} catch (_) {
  db = null;
}

export async function simpanKeFirebaseDanSheets(tipe, data) {
  let firebaseId = "-";
  let firebaseSaved = false;
  let sheetsSent = false;

  if (db) {
    try {
      const colName = tipe === "pengaduan" ? "pengaduan_sampanahan" : "skm_sampanahan";
      const docRef = await addDoc(collection(db, colName), {
        ...data,
        puskesmas: "UPTD Puskesmas Sampanahan",
        createdAt: serverTimestamp()
      });
      firebaseId = docRef.id;
      firebaseSaved = true;
    } catch (_) {
      firebaseSaved = false;
    }
  }

  if (GS_WEBAPP_URL && GS_WEBAPP_URL.startsWith("https://script.google.com/")) {
    try {
      await fetch(GS_WEBAPP_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          tipe,
          ...data,
          firebaseId
        })
      });
      sheetsSent = true;
    } catch (_) {
      sheetsSent = false;
    }
  }

  return { firebaseId, firebaseSaved, sheetsSent };
}
