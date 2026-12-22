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
      subs: [], forms: [], costs: [], budgetWon: 0, activity: [],
    }, p, { stage: st, reqs: p.reqs || [], docs: p.docs || [], miles: p.miles || [],
      subs: p.subs || [], forms: p.forms || [], costs: p.costs || [], activity: p.activity || [] });
  };
  PM.loadApply = function () { return read(AK).map(PM.normApply); };
  PM.saveApply = function (l) { localStorage.setItem(AK, JSON.stringify(l)); };

  PM.normRun = function (r) {
    return Object.assign({
      org: "", kind: "연구과제", budget: "", pm: "", status: "진행중", years: [], tasks: [],
      logs: [], issues: [], fromApplyId: "", created: PM.todayS(),
      subs: [], forms: [], costs: [], budgetWon: 0, activity: [],
    }, r, { years: r.years || [], tasks: r.tasks || [], logs: r.logs || [], issues: r.issues || [],
      subs: r.subs || [], forms: r.forms || [], costs: r.costs || [], activity: r.activity || [] });
  };
  PM.loadRun = function () { return read(RK).map(PM.normRun); };
  PM.saveRun = function (l) { localStorage.setItem(RK, JSON.stringify(l)); };

  /* ---------- 프로젝트 허브(상세 창) 공통: 업체·양식·비용·권한 ----------
     신청 건(apply)과 수행 프로젝트(run) 레코드에 subs/forms/costs/activity 필드를 덧붙여 저장한다. */
  PM.KINDS = { apply: "신청", run: "수행" };
  PM.SUB_ST = ["대기", "진행", "완료", "지연", "보류"];
  PM.FORM_ST = ["미배포", "배포", "제출", "검토완료"];
  PM.COST_CATS = ["인건비", "재료비", "외주·용역비", "시험·분석비", "여비", "회의·행사비", "간접비", "기타"];
  PM.list = function (kind) { return kind === "run" ? PM.loadRun() : PM.loadApply(); };
  PM.getRec = function (kind, id) { return PM.list(kind).find(function (x) { return x.id === id; }) || null; };
  /* 저장 직전에 다시 읽어 그 레코드만 바꾼다(다른 창에서 고친 내용을 덮어쓰지 않게) */
  PM.stamp = function () { var t = new Date(); function z(n) { return String(n).padStart(2, "0"); } return PM.todayS() + " " + z(t.getHours()) + ":" + z(t.getMinutes()); };
  PM.putRec = function (kind, rec) {
    if (kind === "run") { rec.updated = PM.stamp(); rec.updatedBy = PM.user(); }
    var l = PM.list(kind), i = l.findIndex(function (x) { return x.id === rec.id; });
    if (i < 0) l.unshift(rec); else l[i] = rec;
    kind === "run" ? PM.saveRun(l) : PM.saveApply(l);
  };
  PM.recName = function (kind, r) { return kind === "run" ? r.name : r.title; };
  PM.role = function () { return (window.gfUser && window.gfUser() && window.gfUser().role) || ""; };
  PM.recOwner = function (kind, r) { return kind === "run" ? r.pm : r.owner; };
  /* 권한: 관리자 · '담당자' 역할 · 프로젝트 책임자(PM/담당) · 해당 업체 담당자만 고칠 수 있다. 그 외는 보기만. */
  PM.isAdmin = function () { var u = window.gfUser && window.gfUser(); return !!(u && u.admin); };
  /* 총괄PM 권한: 관리자 · 담당자 역할 · 프로젝트 책임자 — 전체 보기·통합·실무자 지정 */
  PM.isLead = function (kind, r) { var u = PM.user(); return !!u && (PM.isAdmin() || PM.role() === "담당자" || PM.recOwner(kind, r) === u || (kind === "run" && !!r.deputy && r.deputy === u)); };
  /* 프로젝트 팀: 총괄PM이 지정한 실무자(team) + 업체 담당자로 적힌 사람 */
  PM.members = function (r) {
    var m = [];
    (r.team || []).concat((r.subs || []).map(function (s) { return s.manager; })).forEach(function (n) { n = (n || "").trim(); if (n && m.indexOf(n) < 0) m.push(n); });
    return m;
  };
  PM.canEdit = function (kind, r, sub) {
    var u = PM.user();
    if (!u) return false;
    if (PM.isAdmin() || PM.role() === "담당자") return true;
    if (PM.recOwner(kind, r) === u || (kind === "run" && r.deputy && r.deputy === u)) return true;
    return !!(sub && sub.manager === u);
  };
  PM.logAct = function (r, text, who) {
    r.activity = r.activity || [];
    r.activity.unshift({ t: new Date().toISOString(), by: who || PM.user() || "—", text: text });
    if (r.activity.length > 200) r.activity.length = 200;
  };
  PM.won = function (n) { return (Math.round(+n || 0)).toLocaleString("ko-KR") + "원"; };
  PM.parseWon = function (v) {
    var s = String(v == null ? "" : v).replace(/[,\s원]/g, "");
    var m = /^(-?[\d.]+)(억|천만|백만|만|천)?$/.exec(s);
    if (!m) return 0;
    var u = { "억": 1e8, "천만": 1e7, "백만": 1e6, "만": 1e4, "천": 1e3 }[m[2]] || 1;
    return Math.round(parseFloat(m[1]) * u);
  };
  PM.costSum = function (r) {
    var by = {}, bySub = {}, spent = 0, paid = 0;
    (r.costs || []).forEach(function (c) {
      var a = +c.amount || 0;
      if (c.type === "정산수령") { paid += a; return; }
      spent += a; by[c.cat] = (by[c.cat] || 0) + a; bySub[c.subId || ""] = (bySub[c.subId || ""] || 0) + a;
    });
    var budget = +r.budgetWon || 0;
    return { spent: spent, paid: paid, budget: budget, rest: budget - spent, rate: budget ? Math.round(spent / budget * 100) : 0, by: by, bySub: bySub };
  };
  PM.subProgress = function (s) {
    var t = s.tasks || [];
    if (t.length) return Math.round(t.filter(function (x) { return x.done; }).length / t.length * 100);
    return s.status === "완료" ? 100 : PM.num(s.progress);
  };
  /* 업체 상태를 기한·완료 여부로 점검해 '지연'을 자동 표시 */
  PM.subStatus = function (s) {
    if (s.status === "완료" || s.status === "보류") return s.status;
    var late = (s.end && PM.left(s.end) < 0) || (s.tasks || []).some(function (t) { return !t.done && t.due && PM.left(t.due) < 0; });
    return late ? "지연" : s.status;
  };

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

  /* ---------- 담당자 입력 자동완성 ----------
     data-who: 이름 한 칸 · data-whos: 쉼표로 여러 명 · data-whol: 여러 줄(‘기업 | 담당 | …’ 형식의 둘째 칸)
     입력하면 바로 목록이 뜨고, 눌러서 선택하거나 직접 입력해도 된다. 목록은 이미 지정된 담당자 + 계정. */
  var ACC_NAMES = [];
  function loadAcc() { if (window.gfAccounts) window.gfAccounts().then(function (l) { ACC_NAMES = l.filter(function (a) { return !a.disabled; }).map(function (a) { return { n: a.name, r: a.role }; }); }).catch(function () {}); }
  PM.knownNames = function () {
    var seen = {}, out = [];
    function add(n, tag) { n = (n || "").trim(); if (n && !seen[n]) { seen[n] = 1; out.push({ n: n, tag: tag }); } }
    try {
      PM.loadRun().forEach(function (r) { add(r.pm, "지정됨"); add(r.deputy, "지정됨"); (r.team || []).forEach(function (x) { add(x, "지정됨"); }); (r.subs || []).forEach(function (s) { add(s.manager, "지정됨"); }); (r.tasks || []).forEach(function (t) { add(t.owner, "지정됨"); }); });
      PM.loadApply().forEach(function (a) { add(a.owner, "지정됨"); });
    } catch (e) {}
    ACC_NAMES.forEach(function (a) { add(a.n, a.r || "계정"); });
    return out;
  };
  var box = null, cur = null;
  function closeBox() { if (box) { box.remove(); box = null; } cur = null; }
  function seg(el) {   /* 현재 편집 중인 조각(앞뒤 위치 포함) */
    var v = el.value, pos = el.selectionStart == null ? v.length : el.selectionStart, mode = el.hasAttribute("data-whol") ? "l" : el.hasAttribute("data-whos") ? "s" : "1";
    if (mode === "1") return { a: 0, b: v.length, q: v.trim() };
    if (mode === "s") { var a = v.lastIndexOf(",", pos - 1) + 1, b = v.indexOf(",", pos); if (b < 0) b = v.length; return { a: a, b: b, q: v.slice(a, b).trim() }; }
    var ls = v.lastIndexOf("\n", pos - 1) + 1, le = v.indexOf("\n", pos); if (le < 0) le = v.length;
    var line = v.slice(ls, le), p1 = line.indexOf("|"); if (p1 < 0 || pos - ls <= p1) return null;
    var p2 = line.indexOf("|", p1 + 1), sa = ls + p1 + 1, sb = p2 < 0 ? le : ls + p2;
    if (pos > sb) return null;
    return { a: sa, b: sb, q: v.slice(sa, sb).trim() };
  }
  function show(el) {
    var sg = seg(el); if (!sg) return closeBox();
    var q = sg.q.toLowerCase(), list = PM.knownNames().filter(function (x) { return x.n.toLowerCase().indexOf(q) >= 0 && x.n !== sg.q; }).slice(0, 8);
    if (!list.length) return closeBox();
    if (!box) { box = document.createElement("div"); box.className = "who-box"; document.body.appendChild(box); }
    cur = { el: el, sg: sg, i: 0, list: list };
    var r = el.getBoundingClientRect();
    var top = r.bottom + 4, h = Math.min(list.length * 36 + 8, 300); if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 4);
    box.style.cssText = "left:" + Math.max(8, Math.min(r.left, innerWidth - 228)) + "px;top:" + top + "px;min-width:" + Math.max(200, Math.min(r.width, 320)) + "px";
    box.innerHTML = list.map(function (x, i) { return '<div class="who-i' + (i === 0 ? " on" : "") + '" data-i="' + i + '"><b>' + PM.esc(x.n) + '</b><small>' + PM.esc(x.tag || "") + "</small></div>"; }).join("");
  }
  function pick(i) {
    if (!cur) return; var el = cur.el, sg = cur.sg, nm = cur.list[i].n, v = el.value, mode = el.hasAttribute("data-whol") ? "l" : el.hasAttribute("data-whos") ? "s" : "1";
    var pre = mode === "1" ? "" : v.slice(0, sg.a), post = mode === "1" ? "" : v.slice(sg.b), lead = mode === "1" ? "" : (/^\s/.test(v.slice(sg.a, sg.a + 1)) || sg.a === 0 || v.charAt(sg.a - 1) === "\n" ? (mode === "s" && sg.a > 0 ? " " : "") : " ");
    if (mode === "l") lead = " "; else if (mode === "s") lead = sg.a > 0 ? " " : "";
    var ins = lead + nm + (mode === "s" ? ", " : mode === "l" ? " " : "");
    el.value = pre + ins + post; var np = (pre + ins).length; try { el.setSelectionRange(np, np); } catch (e) {}
    closeBox(); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); el.focus();
  }
  document.addEventListener("input", function (e) { var t = e.target; if (t && t.matches && t.matches("[data-who],[data-whos],[data-whol]")) show(t); });
  document.addEventListener("focusin", function (e) { var t = e.target; if (t && t.matches && t.matches("[data-who],[data-whos]") && !t.value.trim()) { show(t); } });
  document.addEventListener("keydown", function (e) {
    if (!box || !cur) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); cur.i = (cur.i + (e.key === "ArrowDown" ? 1 : cur.list.length - 1)) % cur.list.length; [].forEach.call(box.children, function (c, i) { c.classList.toggle("on", i === cur.i); }); }
    else if (e.key === "Enter" || e.key === "Tab") { if (e.key === "Enter" || !e.shiftKey) { e.preventDefault(); e.stopPropagation(); pick(cur.i); } }
    else if (e.key === "Escape") { e.stopPropagation(); closeBox(); }
  }, true);
  document.addEventListener("mousedown", function (e) { var it = e.target.closest && e.target.closest(".who-i"); if (it && box) { e.preventDefault(); pick(+it.dataset.i); } else if (!e.target.closest || !e.target.closest("[data-who],[data-whos],[data-whol]")) closeBox(); }, true);
  document.addEventListener("focusout", function () { setTimeout(function () { if (cur && document.activeElement !== cur.el) closeBox(); }, 120); });
  window.addEventListener("scroll", closeBox, true);
  var st = document.createElement("style"); st.textContent = ".who-box{position:fixed;z-index:100000;background:#fff;border:1px solid #cfe0d6;border-radius:12px;box-shadow:0 12px 34px rgba(8,40,28,.22);padding:4px;max-height:308px;overflow-y:auto;font-size:.84rem}.who-i{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:8px 12px;border-radius:8px;cursor:pointer}.who-i.on,.who-i:hover{background:var(--accent-soft,#e3f3eb);color:var(--accent,#0d7a4f)}.who-i small{color:#7a8c83;font-size:.68rem;background:#f0f5f2;border-radius:99px;padding:1px 8px}"; document.head.appendChild(st);
  loadAcc(); window.addEventListener("load", loadAcc);
})();
