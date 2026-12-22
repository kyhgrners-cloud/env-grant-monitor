/* 그린봇 — 모든 G-PM 화면 우측 하단에 떠 있는 내부 AI 도우미 (접기/펼치기, 대화로 질문·수정 요청).
   OpenAI 호환 오픈소스 엔진(Ollama 등)에 브라우저가 직접 연결한다. 변경은 '제안 → 확인 → 적용'이며 로그인한 담당자의 권한 안에서만 이뤄진다. */
(function () {
"use strict";
if (window.top !== window || window.GreenBot || /start\.html$/.test(location.pathname)) return;
var here = (document.currentScript && document.currentScript.src) || "";
var ROOT = here.replace(/assets\/bot\.js.*$/, "");
function loadDeps(cb) {
  if (window.PM) return cb();
  var l = document.createElement("link"); l.rel = "stylesheet"; l.href = ROOT + "assets/pm.css?v=20261224"; document.head.appendChild(l);
  var s = document.createElement("script"); s.src = ROOT + "assets/pm.js?v=20261224"; s.onload = cb; document.head.appendChild(s);
}
loadDeps(function () {
var st = document.createElement("style"); st.id = "gb-css"; st.textContent = `
#gb-fab { position: fixed; right: 22px; bottom: 22px; z-index: 80; display: flex; align-items: center; gap: 8px; border: 0; cursor: pointer;
  background: var(--accent, #0d7a4f); color: #fff; font: inherit; font-size: .9rem; font-weight: 700; padding: 12px 18px; border-radius: 99px;
  box-shadow: 0 8px 24px rgba(10,60,40,.35); }
#gb-fab:hover { filter: brightness(1.08); } #gb-fab .e { font-size: 1.15rem; }
#gb-panel { position: fixed; right: 22px; bottom: 22px; z-index: 81; width: 400px; height: min(640px, calc(100vh - 44px)); display: none; flex-direction: column;
  background: var(--bg, #f3f6f4); border: 1px solid var(--line, #e2e8e4); border-radius: 18px; box-shadow: 0 18px 54px rgba(8,40,28,.28); overflow: hidden; font-size: 16px; }
#gb-panel.on { display: flex; }
#gb-panel .gb-h { display: flex; align-items: center; gap: 6px; padding: 10px 12px; background: var(--sidebar, #0b3d2e); color: #fff; }
#gb-panel .gb-h b { font-size: .95rem; flex: 1; } #gb-panel .gb-h b small { font-weight: 400; font-size: .68rem; color: #9dbfae; margin-left: 6px; }
#gb-panel .gb-h button { border: 0; background: rgba(255,255,255,.12); color: #fff; border-radius: 8px; padding: 5px 9px; font-size: .74rem; cursor: pointer; }
#gb-panel .gb-h button:hover { background: rgba(255,255,255,.25); }
#gb-panel .gb-c { padding: 6px 12px; background: #fff; border-bottom: 1px solid var(--line-soft, #e7ede9); display: flex; gap: 6px; align-items: center; }
#gb-panel .gb-c select { flex: 1; min-width: 0; font-size: .76rem; padding: 4px 6px; border: 1px solid var(--line, #e2e8e4); border-radius: 8px; background: #fff; }
#gb-panel #perm { font-size: .68rem; color: var(--muted, #5f7268); padding: 5px 12px; background: #f7faf8; border-bottom: 1px solid var(--line-soft, #e7ede9); line-height: 1.45; }
#gb-panel .t-body { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
#gb-panel .msg { display: flex; gap: 7px; max-width: 100%; } #gb-panel .msg.me { flex-direction: row-reverse; }
#gb-panel .av { width: 26px; height: 26px; border-radius: 99px; background: var(--accent, #0d7a4f); color: #fff; display: grid; place-items: center; font-size: .62rem; font-weight: 700; flex: none; }
#gb-panel .msg.me .av { background: #5b6b64; }
#gb-panel .bub { background: #fff; border: 1px solid var(--line-soft, #e7ede9); border-radius: 12px; padding: 8px 11px; font-size: .82rem; line-height: 1.6; min-width: 0; overflow-wrap: anywhere; max-width: calc(100% - 34px); }
#gb-panel .msg.me .bub { background: var(--accent-soft, #e3f3eb); border-color: #cfe7da; }
#gb-panel .bub p { margin: 0 0 5px; } #gb-panel .bub p:last-child { margin: 0; } #gb-panel .bub ul { margin: 3px 0 5px 16px; padding: 0; }
#gb-panel .bub code { background: #eef3f0; padding: 1px 4px; border-radius: 4px; font-size: .85em; }
#gb-panel .bub pre { background: #0f2a20; color: #d7f0e2; padding: 8px 10px; border-radius: 8px; overflow-x: auto; font-size: .72rem; margin: 4px 0; }
#gb-panel .acts { margin-top: 8px; border: 1px solid #cfe0d6; background: #f7fbf9; border-radius: 10px; padding: 8px 10px; }
#gb-panel .acts h4 { margin: 0 0 4px; font-size: .74rem; color: var(--accent, #0d7a4f); }
#gb-panel .act { display: flex; gap: 6px; align-items: flex-start; font-size: .76rem; padding: 4px 0; border-bottom: 1px solid var(--line-soft, #e7ede9); }
#gb-panel .act:last-of-type { border-bottom: 0; }
#gb-panel .act .ok, #gb-panel .act .no, #gb-panel .act .done { font-size: .64rem; font-weight: 700; padding: 1px 7px; border-radius: 99px; white-space: nowrap; margin-top: 2px; }
#gb-panel .act .ok { background: var(--accent-soft, #e3f3eb); color: var(--accent, #0d7a4f); } #gb-panel .act .no { background: #fde8e8; color: #b91c1c; } #gb-panel .act .done { background: #e5edfb; color: #2457a7; }
#gb-panel .act .t { flex: 1; } #gb-panel .act .t em { display: block; font-style: normal; font-size: .68rem; color: #b91c1c; }
#gb-panel .acts .row { display: flex; gap: 6px; margin-top: 7px; }
#gb-panel .gb-in { padding: 8px 10px 10px; background: var(--bg, #f3f6f4); border-top: 1px solid var(--line-soft, #e7ede9); }
#gb-panel .chips2 { display: flex; gap: 5px; flex-wrap: wrap; margin-bottom: 6px; }
#gb-panel .chips2 button { font-size: .68rem; padding: 3px 9px; border-radius: 99px; border: 1px solid var(--line, #e2e8e4); background: #fff; color: var(--muted, #5f7268); cursor: pointer; }
#gb-panel .chips2 button:hover { border-color: var(--accent, #0d7a4f); color: var(--accent, #0d7a4f); }
#gb-panel .box { display: flex; gap: 6px; align-items: flex-end; background: #fff; border: 1px solid var(--line, #e2e8e4); border-radius: 12px; padding: 6px 6px 6px 11px; }
#gb-panel .box textarea { flex: 1; border: 0; outline: 0; resize: none; font: inherit; font-size: .84rem; max-height: 110px; min-height: 22px; line-height: 1.45; background: transparent; }
#gb-panel .box button { font-size: .8rem; padding: 7px 13px; }
#gb-panel .setup { padding: 4px 2px; font-size: .8rem; line-height: 1.65; } #gb-panel .setup h2 { font-size: .95rem; margin: 0 0 6px; }
#gb-panel .setup pre { background: #0f2a20; color: #d7f0e2; padding: 8px 10px; border-radius: 8px; font-size: .7rem; overflow-x: auto; white-space: pre-wrap; }
#gb-panel .dots::after { content: "…"; animation: gbbl 1s infinite; } @keyframes gbbl { 50% { opacity: .2; } }
@media (max-width: 560px) { #gb-panel { right: 0; bottom: 0; width: 100vw; height: 82vh; border-radius: 18px 18px 0 0; } #gb-fab { right: 14px; bottom: 14px; } }
`; document.head.appendChild(st);
var fab = document.createElement("button"); fab.id = "gb-fab"; fab.type = "button"; fab.setAttribute("aria-label", "그린봇 열기"); fab.innerHTML = '<span class="e">🤖</span>그린봇';
var panel = document.createElement("div"); panel.id = "gb-panel"; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "그린봇");
panel.innerHTML = '<div class="gb-h"><b>🤖 그린봇<small>내부 AI</small></b><button id="cfgBtn" type="button" title="AI 연결 설정">⚙ 설정</button><button id="newChat" type="button">새 대화</button><button id="fold" type="button" title="접기" aria-label="접기">─</button></div>' +
  '<div class="gb-c"><select id="ctx" aria-label="질문 대상 프로젝트"></select></div><div id="perm"></div><div class="t-body" id="log"></div>' +
  '<div class="gb-in"><div class="chips2" id="chips"></div><div class="box"><textarea id="inp" rows="1" placeholder="질문하거나 수정을 요청하세요"></textarea><button class="primary" id="send" type="button">보내기</button></div></div>';
document.body.appendChild(fab); document.body.appendChild(panel);
var $ = function (s) { return panel.querySelector(s); };
var esc = PM.esc;
var CFG_K = "gt-cfg-v1", CHAT_K = "gt-chat-v1";
var PRESETS = [
  ["Ollama (이 PC, 오픈소스)", "http://localhost:11434/v1", "qwen2.5:7b"],
  ["LM Studio (이 PC)", "http://localhost:1234/v1", ""],
  ["Open WebUI / 사내 서버", "http://localhost:3000/api", ""],
  ["직접 입력 (OpenAI 호환 주소)", "", ""],
];
function cfg() { try { return JSON.parse(localStorage.getItem(CFG_K)) || {}; } catch (e) { return {}; } }
var chat = []; try { chat = JSON.parse(localStorage.getItem(CHAT_K)) || []; } catch (e) {}
var busy = false, ctrl = null;
var me = PM.user(), role = PM.role(), admin = PM.isAdmin();
$("#perm").innerHTML = "<b>" + esc(me) + "</b> (" + esc(admin ? "관리자" : role) + ") · 수정 권한: " + (admin || role === "담당자" ? "모든 프로젝트" : "내가 책임자인 프로젝트 · 내가 담당자인 업체") + ". 변경은 확인 후 이 권한 안에서만 적용됩니다.";

/* ---------- 프로젝트 컨텍스트 ---------- */
function allRecs() {
  return PM.loadApply().map(function (r) { return { kind: "apply", r: r }; }).concat(PM.loadRun().map(function (r) { return { kind: "run", r: r }; }));
}
function fillCtx() {
  var sel = $("#ctx"), qs = new URLSearchParams(location.search), onProj = /project\.html$/.test(location.pathname) && qs.get("k") && qs.get("id");
  var cur = onProj ? qs.get("k") + ":" + qs.get("id") : sessionStorage.getItem("gt-ctx");
  sel.innerHTML = '<option value="">전체 프로젝트 (요약)</option>' + allRecs().map(function (x) {
    var v = x.kind + ":" + x.r.id;
    return '<option value="' + v + '" ' + (v === cur ? "selected" : "") + ">[" + PM.KINDS[x.kind] + "] " + esc(PM.recName(x.kind, x.r) || "(이름 없음)") + "</option>";
  }).join("");
  if (sel.value) sessionStorage.setItem("gt-ctx", sel.value);
}
function compact(kind, r, full) {
  var o = { 종류: PM.KINDS[kind], id: r.id, 이름: PM.recName(kind, r), 책임자: PM.recOwner(kind, r) || "", 상태: kind === "apply" ? r.stage : r.status, 사업비: r.budget || "" };
  if (kind === "apply") o.접수마감 = r.deadline || ""; else { o.기간 = (r.start || "") + "~" + (r.end || ""); }
  var c = PM.costSum(r);
  o.총예산원 = c.budget; o.집행액원 = c.spent; o.집행률 = c.rate + "%";
  o.업체 = r.subs.map(function (s) {
    var x = { id: s.id, 이름: s.name, 역할: s.role || "", 담당자: s.manager || "", 상태: PM.subStatus(s), 진행률: PM.subProgress(s), 종료일: s.end || "" };
    if (full) x.세부과업 = (s.tasks || []).map(function (t) { return { id: t.id, 이름: t.name, 담당: t.owner || "", 기한: t.due || "", 완료: !!t.done }; });
    return x;
  });
  if (full) {
    o.양식 = r.forms.map(function (f) { return { id: f.id, 제목: f.title, 구분: f.kind, 대상: (f.scope && f.scope.length) ? f.scope : "전체", 업체별상태: f.st || {} }; });
    o.최근비용 = r.costs.slice(-12).map(function (x) { return { 일자: x.date, 업체: x.subId, 비목: x.cat, 내용: x.item, 금액원: x.amount, 구분: x.type }; });
    if (kind === "run") { o.과업 = (r.tasks || []).slice(0, 30).map(function (t) { return t.name + " " + PM.num(t.progress) + "%" + (t.end ? " ~" + t.end : ""); }); o.미해결이슈 = (r.issues || []).filter(function (i) { return i.status !== "해결"; }).map(function (i) { return i.title + "(" + i.sev + ")"; }); }
    else { o.요건 = (r.reqs || []).map(function (x) { return x.text + ":" + x.st; }).slice(0, 20); o.서류 = (r.docs || []).map(function (x) { return x.name + ":" + x.st + (x.due ? "~" + x.due : ""); }).slice(0, 20); }
  }
  return o;
}
function system() {
  var sel = $("#ctx").value, recs = allRecs(), data = recs.map(function (x) { var v = x.kind + ":" + x.r.id; return compact(x.kind, x.r, v === sel); });
  var json = JSON.stringify(data); if (json.length > 14000) json = json.slice(0, 14000) + "…(잘림)";
  return "당신은 '그린봇', 그리너스(GREENers)의 프로젝트 관리 도구 G-PM에 내장된 내부 AI 어시스턴트입니다. 한국어로 간결하고 정확하게 답합니다.\n" +
    "오늘 날짜: " + PM.todayS() + ". 현재 사용자: " + me + " (" + role + ").\n" +
    "아래 [프로젝트 데이터]에 있는 내용만 근거로 답하고, 없는 내용은 추측하지 말고 모른다고 말하세요.\n\n" +
    "## 데이터를 바꾸는 요청\n사용자가 추가·수정을 요청하면 먼저 한두 문장으로 무엇을 할지 설명한 뒤, 답변 끝에 ```gpm-action 코드블록 하나에 JSON 배열로 작업을 적으세요. 실제 적용은 사용자가 확인 버튼을 눌러야 이뤄지므로 '적용했다'고 말하지 마세요. 요청이 모호하면 코드블록 없이 되물으세요.\n" +
    "모든 작업에는 \"project\"(프로젝트 id)를 넣습니다. 업체는 \"sub\"에 업체 id 또는 정확한 이름을 씁니다. 금액은 원 단위 숫자, 날짜는 YYYY-MM-DD.\n" +
    "허용 작업(type):\n" +
    '- {"type":"addSub","project":"","name":"","role":"","manager":"","contact":"","start":"","end":""}\n' +
    '- {"type":"updateSub","project":"","sub":"","fields":{"name","role","manager","contact","status(대기|진행|완료|지연|보류)","progress(0-100)","start","end","note"}}\n' +
    '- {"type":"addSubTask","project":"","sub":"","name":"","owner":"","due":""}\n' +
    '- {"type":"completeSubTask","project":"","sub":"","task":"과업 id 또는 이름"}\n' +
    '- {"type":"addCost","project":"","sub":"(선택)","cat":"인건비|재료비|외주·용역비|시험·분석비|여비|회의·행사비|간접비|기타","item":"","amount":0,"date":"","kind":"지출|정산수령"}\n' +
    '- {"type":"addForm","project":"","title":"","kind":"양식|자료|계약·협약|보고서 틀|기타","link":"","ver":"","scope":["업체 이름..."],"note":""}\n' +
    '- {"type":"setFormStatus","project":"","form":"양식 id 또는 제목","sub":"","status":"미배포|배포|제출|검토완료"}\n' +
    '- {"type":"setBudget","project":"","amount":0}\n' +
    '- {"type":"setStage","project":"","stage":"검토중|서류 준비|제출 완료|심사·발표|선정|탈락"}  (신청 건만)\n\n' +
    "[프로젝트 데이터]\n" + json;
}

/* ---------- 작업 해석·적용 ---------- */
var STG = ["검토중", "서류 준비", "제출 완료", "심사·발표", "선정", "탈락"];
function findProj(k) {
  var x = String(k || "").trim(), l = allRecs();
  return l.find(function (a) { return a.r.id === x; }) || l.find(function (a) { return PM.recName(a.kind, a.r) === x; }) || (x ? l.find(function (a) { return (PM.recName(a.kind, a.r) || "").indexOf(x) >= 0; }) : null) ||
    (!x && $("#ctx").value ? l.find(function (a) { return a.kind + ":" + a.r.id === $("#ctx").value; }) : null);  // 프로젝트를 안 적었을 때만 선택한 프로젝트로
}
function findSub(r, k) {
  var x = String(k || "").trim(); if (!x) return null;
  return r.subs.find(function (s) { return s.id === x; }) || r.subs.find(function (s) { return s.name === x; }) || r.subs.find(function (s) { return s.name.indexOf(x) >= 0 || x.indexOf(s.name) >= 0; }) || null;
}
/* 작업 하나를 검사하고(dry) 필요하면 적용한다. 반환 {ok, text, err, apply()} */
function plan(a) {
  var P = findProj(a.project);
  if (!P) return { err: "프로젝트를 찾을 수 없습니다 (" + (a.project || "미지정") + ")" };
  var kind = P.kind, r = P.r, name = PM.recName(kind, r), sub = null, tx;
  function needSub() { sub = findSub(r, a.sub); if (!sub) throw "업체를 찾을 수 없습니다 (" + (a.sub || "미지정") + ")"; }
  var perm = function (s) { if (!PM.canEdit(kind, r, s)) throw "권한 없음 — " + (s ? "업체 담당자(" + (s.manager || "미지정") + ") 또는 " : "") + "프로젝트 책임자(" + (PM.recOwner(kind, r) || "미지정") + ")·담당자 역할만 가능"; };
  try {
    switch (a.type) {
      case "addSub": if (!a.name) throw "업체 이름이 필요합니다"; perm(null);
        tx = "업체 추가: <b>" + esc(a.name) + "</b>" + (a.manager ? " · 담당 " + esc(a.manager) : "") + (a.role ? " · " + esc(a.role) : "");
        return { text: tx, proj: name, apply: function (rr) { rr.subs.push({ id: PM.uid("sub"), name: String(a.name), role: String(a.role || ""), status: "대기", manager: String(a.manager || ""), contact: String(a.contact || ""), start: String(a.start || ""), end: String(a.end || ""), progress: 0, note: "", tasks: [] }); }, log: "업체 추가: " + a.name };
      case "updateSub": needSub(); perm(sub);
        var F = a.fields || {}, allowed = ["name", "role", "manager", "contact", "status", "progress", "start", "end", "note"], ch = [];
        allowed.forEach(function (k) { if (F[k] != null) ch.push(k); });
        if (!ch.length) throw "바꿀 항목이 없습니다";
        if (F.status != null && PM.SUB_ST.indexOf(F.status) < 0) throw "상태 값이 올바르지 않습니다 (" + F.status + ")";
        if (F.manager != null && PM.role() !== "담당자" && PM.recOwner(kind, r) !== me) throw "업체 담당자 변경은 프로젝트 책임자·담당자 역할만 가능합니다";
        tx = "<b>" + esc(sub.name) + "</b> 수정: " + ch.map(function (k) { return esc(k) + " → " + esc(F[k]); }).join(", ");
        return { text: tx, proj: name, apply: function (rr) { var s = rr.subs.find(function (z) { return z.id === sub.id; }); ch.forEach(function (k) { s[k] = k === "progress" ? PM.num(F[k]) : String(F[k]); }); }, log: "업체 수정(" + sub.name + "): " + ch.join(", ") };
      case "addSubTask": needSub(); perm(sub); if (!a.name) throw "과업 이름이 필요합니다";
        return { text: "<b>" + esc(sub.name) + "</b> 세부 과업 추가: " + esc(a.name) + (a.owner ? " · " + esc(a.owner) : "") + (a.due ? " · 기한 " + esc(a.due) : ""), proj: name, apply: function (rr) { rr.subs.find(function (z) { return z.id === sub.id; }).tasks.push({ id: PM.uid("t"), name: String(a.name), owner: String(a.owner || ""), due: String(a.due || ""), done: false }); }, log: "세부 과업 추가(" + sub.name + "): " + a.name };
      case "completeSubTask": needSub(); perm(sub);
        var tk = (sub.tasks || []).find(function (t) { return t.id === a.task || t.name === a.task; }) || (sub.tasks || []).find(function (t) { return t.name.indexOf(String(a.task || "")) >= 0 && a.task; });
        if (!tk) throw "세부 과업을 찾을 수 없습니다 (" + (a.task || "") + ")";
        return { text: "<b>" + esc(sub.name) + "</b> 과업 완료 처리: " + esc(tk.name), proj: name, apply: function (rr) { rr.subs.find(function (z) { return z.id === sub.id; }).tasks.find(function (t) { return t.id === tk.id; }).done = true; }, log: "세부 과업 완료(" + sub.name + "): " + tk.name };
      case "addCost":
        if (a.sub) { needSub(); perm(sub); } else perm(null);
        var amt = PM.parseWon(a.amount), cat = PM.COST_CATS.indexOf(a.cat) >= 0 ? a.cat : "기타";
        if (!amt || !a.item) throw "내용과 금액이 필요합니다";
        var kd = a.kind === "정산수령" ? "정산수령" : "지출";
        return { text: "비용 " + (kd === "정산수령" ? "정산수령 " : "") + "<b>" + PM.won(amt) + "</b> · " + (sub ? esc(sub.name) + " · " : "") + esc(cat) + " · " + esc(a.item), proj: name, apply: function (rr) { rr.costs.push({ id: PM.uid("c"), date: String(a.date || PM.todayS()), type: kd, subId: sub ? sub.id : "", cat: cat, item: String(a.item), amount: amt, link: "", note: "그린봇", by: me }); }, log: "비용 " + PM.won(amt) + " · " + (sub ? sub.name + " · " : "") + a.item };
      case "addForm": perm(null); if (!a.title) throw "제목이 필요합니다";
        var sc = (a.scope || []).map(function (k) { var s = findSub(r, k); if (!s) throw "공유 대상 업체를 찾을 수 없습니다 (" + k + ")"; return s.id; });
        return { text: "양식·자료 등록: <b>" + esc(a.title) + "</b> · 대상 " + (sc.length ? sc.length + "곳" : "전체 업체"), proj: name, apply: function (rr) { rr.forms.unshift({ id: PM.uid("fm"), title: String(a.title), kind: String(a.kind || "양식"), ver: String(a.ver || "1.0"), link: String(a.link || ""), owner: me, date: PM.todayS(), scope: sc, note: String(a.note || ""), st: {} }); }, log: "양식 등록: " + a.title };
      case "setFormStatus": needSub(); perm(sub);
        var fm = r.forms.find(function (f) { return f.id === a.form || f.title === a.form; }) || r.forms.find(function (f) { return a.form && f.title.indexOf(a.form) >= 0; });
        if (!fm) throw "양식을 찾을 수 없습니다 (" + (a.form || "") + ")";
        if (PM.FORM_ST.indexOf(a.status) < 0) throw "상태 값이 올바르지 않습니다 (" + a.status + ")";
        return { text: "양식 ‘" + esc(fm.title) + "’ — <b>" + esc(sub.name) + "</b>: " + esc(a.status), proj: name, apply: function (rr) { var f = rr.forms.find(function (z) { return z.id === fm.id; }); f.st = f.st || {}; f.st[sub.id] = a.status; }, log: "양식 ‘" + fm.title + "’ " + sub.name + ": " + a.status };
      case "setBudget": perm(null); var b = PM.parseWon(a.amount); if (!b) throw "금액이 올바르지 않습니다";
        return { text: "총 예산 설정: <b>" + PM.won(b) + "</b>", proj: name, apply: function (rr) { rr.budgetWon = b; }, log: "총 예산 설정: " + PM.won(b) };
      case "setStage": perm(null); if (kind !== "apply") throw "신청 건에서만 쓸 수 있습니다"; if (STG.indexOf(a.stage) < 0) throw "단계 값이 올바르지 않습니다";
        return { text: "진행 단계: " + esc(r.stage) + " → <b>" + esc(a.stage) + "</b>", proj: name, apply: function (rr) { rr.stage = a.stage; }, log: "진행 단계: " + r.stage + " → " + a.stage };
      default: throw "지원하지 않는 작업입니다 (" + a.type + ")";
    }
  } catch (e) { return { err: typeof e === "string" ? e : "작업을 해석하지 못했습니다" , proj: name }; }
}
function applyPlans(items) {
  var done = 0;
  items.forEach(function (it) {
    if (it.err || it.applied) return;
    var P = findProj(it.a.project); if (!P) return;
    var r = PM.getRec(P.kind, P.r.id); if (!r) return;
    var p2 = plan(it.a); if (p2.err) { it.err = p2.err; return; }      // 적용 직전에 다시 권한·대상 확인
    p2.apply(r); PM.logAct(r, p2.log + " (그린봇 요청)"); PM.putRec(P.kind, r); it.applied = true; done++; window.dispatchEvent(new Event("storage"));
  });
  return done;
}

/* ---------- 화면 ---------- */
function md(t) {
  var s = esc(t).replace(/```[\w-]*\n([\s\S]*?)```/g, function (_, c) { return "<pre>" + c + "</pre>"; });
  s = s.replace(/`([^`\n]+)`/g, "<code>$1</code>").replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
  var out = [], list = false;
  s.split("\n").forEach(function (l) {
    var m = /^\s*[-*] (.*)$/.exec(l) || /^\s*\d+[.)] (.*)$/.exec(l);
    if (m) { if (!list) { out.push("<ul>"); list = true; } out.push("<li>" + m[1] + "</li>"); }
    else { if (list) { out.push("</ul>"); list = false; } out.push(l.trim() ? "<p>" + l + "</p>" : ""); }
  });
  if (list) out.push("</ul>");
  return out.join("").replace(/<p>(<pre>)/g, "$1").replace(/(<\/pre>)<\/p>/g, "$1");
}
function parseActions(text) {
  var m = /```(?:gpm-action|json)\s*\n([\s\S]*?)```/.exec(text), acts = null;
  if (!m) return { text: text, acts: null };
  try { var j = JSON.parse(m[1]); acts = Array.isArray(j) ? j : [j]; } catch (e) { return { text: text.replace(m[0], "").trim(), acts: null, bad: true }; }
  return { text: text.replace(m[0], "").trim(), acts: acts.filter(function (a) { return a && typeof a === "object"; }) };
}
function actsHtml(m, i) {
  var items = m.items;
  return '<div class="acts"><h4>제안된 변경 ' + items.length + "건 — 확인 후 적용</h4>" + items.map(function (it) {
    var p = it.p;
    return '<div class="act"><span class="' + (it.applied ? "done" : p.err ? "no" : "ok") + '">' + (it.applied ? "적용됨" : p.err ? "불가" : "가능") + '</span><span class="t">' + (p.proj ? "<small class=\"muted\">" + esc(p.proj) + "</small><br>" : "") + (p.err ? "<em>" + esc(p.err) + "</em>" : p.text) + "</span></div>";
  }).join("") + (items.some(function (x) { return !x.applied && !x.p.err; }) ? '<div class="row"><button class="primary btn-s" data-apply="' + i + '">가능한 변경 모두 적용</button><button class="btn-s" data-skip="' + i + '">취소</button></div>' : "") + "</div>";
}
function draw() {
  var el = $("#log");
  if (!chat.length) {
    var c = cfg(), ok = c.base && c.model;
    el.innerHTML = '<div class="setup pcard"><div class="pcard-b"><h2 style="margin:0 0 6px">그린봇에 오신 것을 환영합니다</h2>' +
      "<p style=\"font-size:.88rem;line-height:1.7;margin:0 0 8px\">프로젝트·업체·비용·양식 데이터를 읽고 질문에 답하며, “A산업 담당자를 바꿔줘”, “시험 성적서 150만원 비용 추가” 같은 요청을 <b>제안 → 확인 → 적용</b> 순서로 처리합니다. 수정은 로그인한 담당자의 권한 안에서만 되고, 모든 변경은 프로젝트 변경 이력에 남습니다.</p>" +
      (ok ? '<p style="font-size:.86rem">AI 연결: <b>' + esc(c.base) + "</b> · 모델 <b>" + esc(c.model) + "</b></p>" :
        '<div style="font-size:.86rem;line-height:1.7"><b>먼저 AI를 연결하세요.</b> 오픈소스 모델을 내 PC에서 돌리는 방법(Ollama):<pre># 1) Ollama 설치(ollama.com) 후, 모델 받기\nollama pull qwen2.5:7b\n# 2) 이 사이트에서 접속할 수 있게 허용(PowerShell)\n$env:OLLAMA_ORIGINS="https://kyhgrners-cloud.github.io"; ollama serve</pre>' +
        "LM Studio, Open WebUI, llama.cpp 서버 등 <b>OpenAI 호환 주소</b>를 제공하는 도구는 모두 연결됩니다. 주소·키는 이 브라우저에만 저장되고 서버로 올라가지 않습니다.</div>") +
      '<div style="margin-top:12px"><button class="primary" id="cfgBtn2">⚙ AI 연결 설정</button></div></div></div>';
    var b = $("#cfgBtn2"); if (b) b.onclick = cfgDialog; return;
  }
  el.innerHTML = chat.map(function (m, i) {
    if (m.role === "user") return '<div class="msg me"><div class="av">나</div><div class="bub">' + md(m.content) + "</div></div>";
    return '<div class="msg"><div class="av">GT</div><div class="bub">' + (m.pending ? '<span class="dots">답변 작성 중</span>' : md(m.content || "")) + (m.items ? actsHtml(m, i) : "") + (m.err ? '<p style="color:var(--bad)">' + esc(m.err) + "</p>" : "") + "</div></div>";
  }).join("");
  el.scrollTop = el.scrollHeight;
}
function persist() { localStorage.setItem(CHAT_K, JSON.stringify(chat.slice(-40).map(function (m) { return { role: m.role, content: m.content, items: m.items ? m.items.map(function (x) { return { a: x.a, applied: x.applied }; }) : undefined }; }))); }
function hydrate() { chat.forEach(function (m) { if (m.items) m.items = m.items.map(function (x) { return { a: x.a, applied: x.applied, p: plan(x.a) }; }); }); }

/* ---------- AI 호출 (OpenAI 호환, 스트리밍) ---------- */
async function ask(text) {
  var c = cfg();
  if (!c.base || !c.model) { cfgDialog(); PM.toast("먼저 AI 연결을 설정하세요"); return; }
  if (busy) return;
  busy = true; $("#send").textContent = "중지";
  chat.push({ role: "user", content: text });
  var m = { role: "assistant", content: "", pending: true }; chat.push(m); draw();
  var msgs = [{ role: "system", content: system() }].concat(chat.slice(0, -1).slice(-14).map(function (x) { return { role: x.role, content: x.content }; }));
  ctrl = new AbortController();
  try {
    var res = await fetch(c.base.replace(/\/+$/, "") + "/chat/completions", { method: "POST", signal: ctrl.signal, headers: Object.assign({ "Content-Type": "application/json" }, c.key ? { Authorization: "Bearer " + c.key } : {}), body: JSON.stringify({ model: c.model, messages: msgs, stream: true, temperature: 0.2 }) });
    if (!res.ok) throw new Error("AI 서버 응답 오류 (" + res.status + ") " + (await res.text().catch(function () { return ""; })).slice(0, 200));
    var ct = res.headers.get("content-type") || "";
    if (ct.indexOf("text/event-stream") < 0) { var j = await res.json(); m.content = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || ""; }
    else {
      var rd = res.body.getReader(), dec = new TextDecoder(), buf = "";
      for (;;) {
        var r = await rd.read(); if (r.done) break;
        buf += dec.decode(r.value, { stream: true });
        var lines = buf.split("\n"); buf = lines.pop();
        lines.forEach(function (l) {
          l = l.trim(); if (l.indexOf("data:") !== 0) return; var d = l.slice(5).trim(); if (d === "[DONE]") return;
          try { var o = JSON.parse(d), dl = o.choices && o.choices[0] && o.choices[0].delta; if (dl && dl.content) { m.content += dl.content; m.pending = false; } } catch (e) {}
        });
        m.pending = !m.content; draw();
      }
    }
    m.pending = false;
    var pa = parseActions(m.content);
    m.content = pa.text || (pa.acts ? "아래 변경을 제안합니다." : m.content);
    if (pa.bad) m.err = "변경 제안의 형식을 읽지 못했습니다. 요청을 조금 더 구체적으로 다시 보내 주세요.";
    if (pa.acts && pa.acts.length) m.items = pa.acts.slice(0, 20).map(function (a) { return { a: a, p: plan(a) }; });
  } catch (e) {
    m.pending = false;
    m.err = e.name === "AbortError" ? "응답을 중지했습니다." : "AI에 연결하지 못했습니다: " + (e.message || e) + " — ⚙ AI 연결 설정에서 주소·모델을 확인하세요. (Ollama는 OLLAMA_ORIGINS 허용이 필요합니다)";
  }
  busy = false; ctrl = null; $("#send").textContent = "보내기"; persist(); draw();
}

/* ---------- 설정 ---------- */
function cfgDialog() {
  var c = cfg();
  PM.dialog({
    title: "AI 연결 설정",
    body: '<div class="fgrid"><label class="fld full">엔진 종류<select id="gP">' + PRESETS.map(function (p, i) { return '<option value="' + i + '">' + esc(p[0]) + "</option>"; }).join("") + "</select></label>" +
      '<label class="fld full">서버 주소 (OpenAI 호환, …/v1)<input type="text" id="gB" value="' + esc(c.base || PRESETS[0][1]) + '"></label>' +
      '<label class="fld">모델 이름<input type="text" id="gM" list="gML" value="' + esc(c.model || PRESETS[0][2]) + '"><datalist id="gML"></datalist></label>' +
      '<label class="fld">API 키 (필요한 경우만)<input type="text" id="gK" value="' + esc(c.key || "") + '" autocomplete="off" placeholder="없으면 비워 두세요"></label></div>' +
      '<p class="muted" style="font-size:.76rem;line-height:1.6;margin:10px 0 0">주소와 키는 <b>이 브라우저에만</b> 저장됩니다(공개 저장소·서버로 올라가지 않음). 이 사이트는 정적 페이지라, AI는 내 PC나 사내 서버의 오픈소스 엔진(Ollama · LM Studio · Open WebUI 등)에 직접 연결합니다.</p><div id="gSt" style="font-size:.8rem;margin-top:8px"></div>',
    buttons: [{ label: "연결 확인·모델 불러오기", left: true, onClick: async function (rt) {
      var st = rt.querySelector("#gSt"), base = PM.v(rt, "gB").replace(/\/+$/, ""), key = PM.v(rt, "gK"); st.textContent = "확인 중…";
      try { var r = await fetch(base + "/models", { headers: key ? { Authorization: "Bearer " + key } : {} }); if (!r.ok) throw new Error("응답 " + r.status);
        var j = await r.json(), ids = (j.data || j.models || []).map(function (x) { return x.id || x.name || x.model; }).filter(Boolean);
        rt.querySelector("#gML").innerHTML = ids.map(function (i) { return '<option value="' + esc(i) + '">'; }).join("");
        if (ids.length && !PM.v(rt, "gM")) rt.querySelector("#gM").value = ids[0];
        st.innerHTML = '<span style="color:var(--accent)">연결됨 — 모델 ' + ids.length + "개: " + esc(ids.slice(0, 6).join(", ")) + "</span>";
      } catch (e) { st.innerHTML = '<span style="color:var(--bad)">연결 실패: ' + esc(e.message) + " — 서버가 켜져 있는지, 주소와 허용 설정(OLLAMA_ORIGINS)을 확인하세요.</span>"; } } },
      { label: "취소" },
      { label: "저장", cls: "primary", onClick: function (rt, close) { localStorage.setItem(CFG_K, JSON.stringify({ base: PM.v(rt, "gB"), model: PM.v(rt, "gM"), key: PM.v(rt, "gK") })); close(); PM.toast("저장했습니다"); draw(); } }],
    onOpen: function (rt) { rt.querySelector("#gP").onchange = function () { var p = PRESETS[+this.value]; if (p[1]) { rt.querySelector("#gB").value = p[1]; rt.querySelector("#gM").value = p[2]; } }; },
  });
}


/* ---------- 열기·접기 ---------- */
function setOpen(o) {
  panel.classList.toggle("on", o); fab.style.display = o ? "none" : "";
  localStorage.setItem("gb-open-v1", o ? "1" : "0");
  if (o) { fillCtx(); draw(); setTimeout(function () { $("#inp").focus(); }, 30); }
}
fab.onclick = function () { setOpen(true); };
$("#fold").onclick = function () { setOpen(false); };
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && panel.classList.contains("on") && !document.querySelector(".dlg-bk") && document.activeElement === document.body) setOpen(false); });
$("#cfgBtn").onclick = cfgDialog;
$("#newChat").onclick = function () { if (busy && ctrl) ctrl.abort(); chat = []; persist(); draw(); };
$("#ctx").onchange = function () { sessionStorage.setItem("gt-ctx", this.value); };
$("#send").onclick = function () { if (busy && ctrl) { ctrl.abort(); return; } var v = $("#inp").value.trim(); if (!v) return; $("#inp").value = ""; $("#inp").style.height = "auto"; ask(v); };
$("#inp").addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#send").click(); } });
$("#inp").addEventListener("input", function () { this.style.height = "auto"; this.style.height = Math.min(110, this.scrollHeight) + "px"; });
$("#chips").innerHTML = ["지금 확인할 사항 정리", "지연된 업체와 담당자", "양식 제출 현황", "비용 집행 현황"].map(function (t) { return '<button type="button">' + t + "</button>"; }).join("");
$("#chips").onclick = function (e) { var b = e.target.closest("button"); if (b) ask(b.textContent); };
$("#log").addEventListener("click", function (e) {
  var a = e.target.closest("[data-apply]"), s = e.target.closest("[data-skip]");
  if (a) { var m = chat[+a.dataset.apply], n = applyPlans(m.items); m.items.forEach(function (x) { x.p = plan(x.a); }); persist(); draw(); PM.toast(n + "건 적용했습니다"); }
  if (s) { delete chat[+s.dataset.skip].items; persist(); draw(); }
});
window.addEventListener("storage", function () { if (panel.classList.contains("on")) { var v = $("#ctx").value; fillCtx(); $("#ctx").value = v || $("#ctx").value; } });
window.GreenBot = { open: function (ctxKey) { if (ctxKey) sessionStorage.setItem("gt-ctx", ctxKey); setOpen(true); } };
fillCtx(); hydrate();
setOpen(localStorage.getItem("gb-open-v1") === "1");
});
})();
