/* 프로젝트 관리(신청·수행) 공통 모듈 — 저장소·날짜·대화상자.
   데이터는 이 브라우저(localStorage)에 저장되며, "백업 내보내기/가져오기"로 옮길 수 있다.
     apply-data-v1 : 신청 건 목록 (홈 '신청 중인 공고'와 같은 키 — 기존 데이터 호환)
     run-data-v1   : 수행 프로젝트 목록 */
(function () {
  "use strict";
  var PM = (window.PM = {});

  /* ---------- 기본 유틸 ---------- */
  PM.esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  PM.uid = function (p) {
    return (p || "id") + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  };
  function pad(n) { return String(n).padStart(2, "0"); }

  /* 날짜는 'YYYY-MM-DD' 문자열로 저장, 계산은 일(day) 번호로 한다 */
  PM.dn = function (s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || "");
    return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5) : null;
  };
  PM.ds = function (n) {
    var d = new Date(n * 864e5);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  };
  PM.todayN = function () {
    var t = new Date();
    return Math.round(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 864e5);
  };
  PM.todayS = function () { return PM.ds(PM.todayN()); };
  PM.md = function (s) { var m = /\d{4}-(\d{2})-(\d{2})/.exec(s || ""); return m ? m[1] + "." + m[2] : "—"; };
  PM.ymd = function (s) { return s ? String(s).replace(/-/g, ".") : "—"; };
  /* 남은 일수 (마감 당일 = 0) */
  PM.left = function (s) { var n = PM.dn(s); return n == null ? null : n - PM.todayN(); };
  PM.ddBadge = function (s) {
    var d = PM.left(s);
    if (d == null) return "";
    if (d < 0) return '<span class="dd past">마감</span>';
    return '<span class="dd' + (d <= 7 ? " urgent" : "") + '">D-' + (d === 0 ? "DAY" : d) + "</span>";
  };
  /* 시작일에서 n개월 뒤의 전날 (연차 종료일 계산용) */
  PM.addMonthsEnd = function (s, n) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (!m) return s;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1 + n, +m[3]));
    // 말일 넘침 보정 (예: 1/31 + 1개월)
    if (d.getUTCDate() !== +m[3]) d = new Date(Date.UTC(+m[1], +m[2] - 1 + n + 1, 0));
    return PM.ds(Math.round(d.getTime() / 864e5) - 1);
  };
  PM.addMonthsStart = function (s, n) { return PM.ds(PM.dn(PM.addMonthsEnd(s, n)) + 1); };
  PM.monthsBetween = function (a, b) {
    var x = /^(\d{4})-(\d{2})/.exec(a), y = /^(\d{4})-(\d{2})/.exec(b);
    if (!x || !y) return 12;
    return (+y[1] - +x[1]) * 12 + (+y[2] - +x[2]) + 1;
  };
  PM.user = function () { return (window.gfUser && window.gfUser() && window.gfUser().name) || ""; };
  PM.num = function (v) { return Math.max(0, Math.min(100, Math.round(+v || 0))); };

  /* ---------- 저장소 ---------- */
  var AK = "apply-data-v1", RK = "run-data-v1";
  PM.STAGES = ["검토중", "서류 준비", "제출 완료", "심사·발표", "선정", "탈락"];

  function read(k) { try { var v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : []; } catch (e) { return []; } }

  PM.normApply = function (p) {
    var st = p.stage;
    if (st === "발표 대기" || st === "발표대기" || st === "심사중") st = "심사·발표";
    if (PM.STAGES.indexOf(st) < 0) st = "서류 준비";
    return Object.assign({
      org: p.memo || "", url: "", srcId: "", budget: "", owner: "", priority: "보통",
      notes: "", reqs: [], docs: [], miles: [], runId: "", created: PM.todayS(),
    }, p, { stage: st, reqs: p.reqs || [], docs: p.docs || [], miles: p.miles || [] });
  };
  PM.loadApply = function () { return read(AK).map(PM.normApply); };
  PM.saveApply = function (l) { localStorage.setItem(AK, JSON.stringify(l)); };

  PM.normRun = function (r) {
    return Object.assign({
      org: "", kind: "연구과제", budget: "", pm: "", status: "진행중", years: [], tasks: [],
      logs: [], issues: [], fromApplyId: "", created: PM.todayS(),
    }, r, { years: r.years || [], tasks: r.tasks || [], logs: r.logs || [], issues: r.issues || [] });
  };
  PM.loadRun = function () { return read(RK).map(PM.normRun); };
  PM.saveRun = function (l) { localStorage.setItem(RK, JSON.stringify(l)); };

  /* ---------- 백업 ---------- */
  PM.backup = function () {
    var blob = new Blob([JSON.stringify({
      app: "g-pm", version: 1, exported: new Date().toISOString(),
      apply: PM.loadApply(), run: PM.loadRun(),
    }, null, 1)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "g-pm-백업-" + PM.todayS() + ".json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  };
  PM.restore = function (file, cb) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var j = JSON.parse(r.result);
        if (!j || j.app !== "g-pm") throw new Error("G-PM 백업 파일이 아닙니다");
        if (!confirm("이 브라우저의 신청 " + PM.loadApply().length + "건 · 수행 " + PM.loadRun().length +
          "건을 백업 파일 내용(신청 " + (j.apply || []).length + " · 수행 " + (j.run || []).length + ")으로 바꿀까요?")) return;
        PM.saveApply(j.apply || []);
        PM.saveRun(j.run || []);
        cb(null);
      } catch (e) { cb(e); }
    };
    r.readAsText(file, "utf-8");
  };

  /* ---------- 토스트 / 대화상자 ---------- */
  var toastEl, toastT;
  PM.toast = function (msg) {
    if (!toastEl) { toastEl = document.createElement("div"); toastEl.className = "toast"; document.body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove("on"); }, 2200);
  };

  /* opts: {title, body(html), wide, buttons:[{label, cls, left, onClick(root, close)}], onOpen(root, close)} */
  PM.dialog = function (opts) {
    var bk = document.createElement("div");
    bk.className = "dlg-bk";
    bk.innerHTML = '<div class="dlg' + (opts.wide ? " wide" : "") + '" role="dialog" aria-modal="true">' +
      '<div class="dlg-h"><h3>' + PM.esc(opts.title || "") + '</h3><button class="x-btn" data-x type="button" aria-label="닫기">✕</button></div>' +
      '<div class="dlg-b">' + (opts.body || "") + '</div>' +
      '<div class="dlg-f">' + (opts.buttons || []).map(function (b, i) {
        return '<button type="button" data-b="' + i + '" class="' + (b.cls || "") + (b.left ? " left" : "") + '">' + PM.esc(b.label) + "</button>";
      }).join("") + "</div></div>";
    document.body.appendChild(bk);
    function close() { bk.remove(); document.removeEventListener("keydown", onKey); }
    function onKey(e) {
      if (e.key !== "Escape") return;
      var all = document.querySelectorAll(".dlg-bk");
      if (all[all.length - 1] === bk) close();
    }
    document.addEventListener("keydown", onKey);
    bk.addEventListener("mousedown", function (e) { if (e.target === bk) close(); });
    bk.addEventListener("click", function (e) {
      if (e.target.closest("[data-x]")) { close(); return; }
      var b = e.target.closest("[data-b]");
      if (b) {
        var def = opts.buttons[+b.dataset.b];
        if (def.onClick) def.onClick(bk, close);
        else close();
      }
    });
    if (opts.onOpen) opts.onOpen(bk, close);
    var f = bk.querySelector("input:not([type=hidden]),textarea,select");
    if (f && !opts.noFocus) setTimeout(function () { f.focus(); }, 30);
    return { el: bk, close: close };
  };
  PM.v = function (root, id) { var e = root.querySelector("#" + id); return e ? e.value.trim() : ""; };

  /* 숨김 파일 입력으로 백업 가져오기 연결 */
  PM.bindBackup = function (btnExport, btnImport, fileInput, onDone) {
    btnExport.addEventListener("click", PM.backup);
    btnImport.addEventListener("click", function () { fileInput.click(); });
    fileInput.addEventListener("change", function (e) {
      var f = e.target.files[0];
      if (!f) return;
      PM.restore(f, function (err) {
        if (err) alert("가져오기 실패: " + err.message);
        else { PM.toast("백업을 불러왔습니다"); onDone(); }
      });
      e.target.value = "";
    });
  };

  PM.annCache = null;
  PM.loadAnn = function () {
    if (PM.annCache) return PM.annCache;
    PM.annCache = fetch("data/announcements.json?t=" + Date.now()).then(function (r) { return r.json(); })
      .then(function (d) { return d.announcements || []; }).catch(function () { return []; });
    return PM.annCache;
  };
})();
