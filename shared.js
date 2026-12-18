/* shared.js - used by index.html (attendance) and payroll.html (payroll and combat power).
   Keep this file next to both pages in the same folder. */
(function (root) {
  "use strict";
  var BM = {};

  /* ===== ONLINE SETUP (one place for both pages) ===== */
  BM.FIREBASE_CONFIG = {
  apiKey: "AIzaSyABYa8UU1c-dnE8TBF584nvBBr7vHOXWNE",
  authDomain: "bloodmoon-fa5d7.firebaseapp.com",
  projectId: "bloodmoon-fa5d7",
  storageBucket: "bloodmoon-fa5d7.firebasestorage.app",
  messagingSenderId: "756532624047",
  appId: "1:756532624047:web:fda822aad817d9b9fc325a"
};
  /* KEEP THIS LIST: every address here can edit both pages. Write them in lowercase. */
  BM.ADMIN_EMAILS = ["nfs.pdm13@gmail.com", "mrvgamingofficial@gmail.com"];
  /* The owner sees the changelog and is the only one who can change the admin percentages (also enforced by the database rules). */
  BM.OWNER_EMAIL = "nfs.pdm13@gmail.com";
  /* ===== END SETUP ===== */

  BM.TYPES = ["El Sera", "Kransia", "Conquest", "Rift"];
  BM.configured = function () {
    var c = BM.FIREBASE_CONFIG;
    return !!(c && c.apiKey && c.apiKey.indexOf("PASTE") === -1);
  };
  BM.isOwner = function (email) {
    return !!email && String(BM.OWNER_EMAIL).toLowerCase() === String(email).toLowerCase();
  };
  BM.isAdmin = function (email) {
    return BM.ADMIN_EMAILS.some(function (e) { return String(e).toLowerCase() === String(email || "").toLowerCase(); });
  };

  /* ---------- small helpers ---------- */
  BM.esc = function (s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  };
  BM.nameKey = function (n) { return String(n).normalize("NFKC").trim().toLowerCase(); };
  BM.mk = function (p, b) { return p + "|" + b; };
  BM.pad = function (n) { return String(n).padStart(2, "0"); };
  BM.iso = function (d) { return d.getFullYear() + "-" + BM.pad(d.getMonth() + 1) + "-" + BM.pad(d.getDate()); };
  BM.short = function (s) { return new Date(s + "T00:00").toLocaleDateString([], { month: "short", day: "numeric" }); };
  BM.canon = function canon(v) {
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + canon(v[k]); }).join(",") + "}";
    return JSON.stringify(v);
  };

  /* ---------- weeks and attendance (state = { players, bosses, marks, weekStart }) ---------- */
  BM.weekOf = function (state, dateStr) {
    if (!dateStr) return "nodate";
    var d = new Date(dateStr + "T00:00");
    d.setDate(d.getDate() - ((d.getDay() - Number(state.weekStart) + 7) % 7));
    return BM.iso(d);
  };
  BM.weekLabel = function (state, key) {
    if (key === "all") return "All time";
    if (key === "nodate") return "No date";
    var e = new Date(key + "T00:00");
    e.setDate(e.getDate() + 6);
    return "Week of " + BM.short(key) + " – " + BM.short(BM.iso(e));
  };
  BM.weekKeys = function (state) {
    var seen = {};
    state.bosses.forEach(function (b) { seen[BM.weekOf(state, b.date)] = true; });
    var keys = Object.keys(seen).filter(function (k) { return k !== "nodate"; }).sort().reverse();
    if (seen.nodate) keys.push("nodate");
    return keys;
  };
  BM.attended = function (state, p, bosses) {
    return bosses.filter(function (b) { return state.marks[BM.mk(p.id, b.id)]; }).length;
  };
  BM.pct = function (state, p, bosses) { return bosses.length ? (BM.attended(state, p, bosses) / bosses.length) * 100 : 0; };
  BM.cls = function (v) { return v >= 75 ? "good" : (v >= 50 ? "mid" : "low"); };

  /* ---------- name matching (used by the combat power reader) ---------- */
  function norm(s) {
    return String(s).toLowerCase().replace(/0/g, "o").replace(/[1|!i]/g, "l").replace(/[5$]/g, "s").replace(/8/g, "b").replace(/[^a-z0-9]/g, "");
  }
  function lev(a, b) {
    var m = a.length, n = b.length, prev = [], cur, i, j;
    if (!m) return n; if (!n) return m;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur = [i];
      for (j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  BM.similarity = function (cand, name) {
    var a = norm(cand), b = norm(name);
    if (a.length < 2 || b.length < 2) return 0;
    if (a === b) return 1;
    if (b.length <= 3) return 0;
    var best = 1 - lev(a, b) / Math.max(a.length, b.length);
    if (b.length >= 5 && a.indexOf(b) !== -1) best = Math.max(best, 0.88);
    return best;
  };

  /* ---------- reads the name and combat power from OCR words (Tesseract word list with boxes) ---------- */
  BM.parseCpRows = function (words) {
    var W = [];
    (words || []).forEach(function (w) {
      var t = String(w.text || "").trim();
      if (!t || !w.bbox || (w.confidence !== undefined && w.confidence < 25)) return;
      W.push({ t: t, x0: w.bbox.x0, x1: w.bbox.x1, cy: (w.bbox.y0 + w.bbox.y1) / 2, h: w.bbox.y1 - w.bbox.y0 });
    });
    if (!W.length) return [];
    var hs = W.map(function (w) { return w.h; }).sort(function (a, b) { return a - b; });
    var band = (hs[Math.floor(hs.length / 2)] || 20) * 0.7;
    var numRe = /^[0-9OoIl|]{1,3}([,.][0-9OoIl|]{3})+$/;
    var rows = [];
    W.forEach(function (n) {
      if (!numRe.test(n.t)) return;
      var left = W.filter(function (w) { return w !== n && Math.abs(w.cy - n.cy) <= band && w.x1 <= n.x0 + 2; }).sort(function (a, b) { return a.x0 - b.x0; });
      /* contribution numbers have a label or another number to their left, combat power does not */
      if (left.some(function (w) { return /contribution|weekly|total/i.test(w.t) || numRe.test(w.t); })) return;
      var digits = n.t.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1").replace(/[^0-9]/g, "");
      var cp = parseInt(digits, 10);
      if (!(cp >= 1000 && cp <= 9999999)) return;
      var parts = left.filter(function (w) { return /[A-Za-z0-9]/.test(w.t); }).map(function (w) { return w.t; });
      if (parts.length > 1) {
        var longer = parts.filter(function (t) { return t.length > 1; });
        if (longer.length) parts = longer;
      }
      rows.push({ text: parts.join(" ").trim(), cp: cp, y: n.cy });
    });
    rows.sort(function (a, b) { return a.y - b.y; });
    return rows;
  };

  /* ---------- changelog: one small record per change, only the owner can read them ---------- */
  BM.log = function (cloud, user, area, text, page) {
    try {
      if (!cloud || !cloud.ready || !user) return;
      var fs = cloud.fs;
      fs.addDoc(fs.collection(cloud.db, "changelog"), {
        t: Date.now(), by: String(user.email || "").toLowerCase(), area: String(area), text: String(text).slice(0, 400), page: String(page || "")
      }).catch(function () {});
    } catch (e) {}
  };

  /* ---------- Firebase connection (read and sign-in) ---------- */
  BM.connect = async function (h) {
    var cloud = { ready: false, user: null };
    var base = "https://www.gstatic.com/firebasejs/10.12.2/";
    try {
      var appMod = await import(base + "firebase-app.js");
      var authMod = await import(base + "firebase-auth.js");
      var fs = await import(base + "firebase-firestore.js");
      cloud.app = appMod.initializeApp(BM.FIREBASE_CONFIG);
      cloud.authMod = authMod; cloud.auth = authMod.getAuth(cloud.app);
      cloud.fs = fs; cloud.db = fs.getFirestore(cloud.app);
      cloud.ready = true;
      if (h.onRoster) fs.onSnapshot(fs.doc(cloud.db, "roster", "main"), h.onRoster, h.onError);
      if (h.onMarks) fs.onSnapshot(fs.collection(cloud.db, "marks"), h.onMarks, h.onError);
      if (h.onSettings) fs.onSnapshot(fs.doc(cloud.db, "settings", "admin"), h.onSettings, function () {});
      authMod.onAuthStateChanged(cloud.auth, function (u) { cloud.user = u; h.onAuth(u); });
    } catch (err) {
      h.onError(err);
    }
    return cloud;
  };
  BM.signIn = function (cloud, onErr) {
    var A = cloud.authMod;
    return A.signInWithPopup(cloud.auth, new A.GoogleAuthProvider()).catch(onErr);
  };
  BM.signOut = function (cloud) { return cloud.authMod.signOut(cloud.auth); };


  /* ---------- master password for "Delete all data" (only a slow hash is stored here, not the password) ---------- */
  BM.RESET_SALT = "bloodmoon-reset-v1";
  BM.RESET_ITER = 150000;
  BM.RESET_HASH = "2fbd1932e3d49f0015757ea34f30f815a99fa54cbd25ba90b4b427d706ad8228";
  BM.checkResetPassword = async function (pw) {
    try {
      var enc = new TextEncoder();
      var key = await crypto.subtle.importKey("raw", enc.encode(String(pw)), "PBKDF2", false, ["deriveBits"]);
      var bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(BM.RESET_SALT), iterations: BM.RESET_ITER, hash: "SHA-256" }, key, 256);
      var hex = Array.prototype.map.call(new Uint8Array(bits), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
      return hex === BM.RESET_HASH;
    } catch (e) { return false; }
  };

  root.BM = BM;
})(window);
