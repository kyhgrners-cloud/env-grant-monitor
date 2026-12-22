/* GREENers-R&D Finder 담당자 로그인 (정적 사이트용 간이 인증).
 * 비밀번호는 솔트+SHA-256 해시로만 저장한다. 공개 저장소이므로
 * 이 잠금은 "접근 구분"용이지 기밀 보호 수단이 아니다. */
(function () {
  "use strict";

  var KEY = "gf-auth-v1";
  var MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7일

  /* 내장 계정: 김영화는 실무자이자 관리자(admin). 나머지 계정은 data/accounts.json(관리자 페이지에서 관리)과
     이 브라우저의 임시 변경분(gf-accounts-local-v1)을 합쳐서 쓴다. */
  var BUILTIN = [
    { name: "김영화", role: "실무자", admin: true,
      salt: "64024174d1f10003",
      hash: "9f9b898581d03fc455e022efaca3770de136850a7773a02b3160bf44ed4f2bad" },
    { name: "담당자", role: "담당자",
      salt: "2ea73e1cc48c3250",
      hash: "cf7e00760e609ac81401f95df6e3566f5935a4cb628c0efa151086a62290ec3c" },
  ];
  var LOCAL_K = "gf-accounts-local-v1";
  var ADMIN_NAME = "김영화";

  function localExtra() { try { return JSON.parse(localStorage.getItem(LOCAL_K)) || []; } catch (e) { return []; } }
  /* base 목록에 extra(추가·수정·삭제·중지)를 덮어 합친다. 관리자 계정은 지울 수도 중지할 수도 없고 비밀번호만 바꿀 수 있다 */
  function merge(base, extra) {
    var list = base.map(function (a) { return Object.assign({}, a); });
    (extra || []).forEach(function (e) {
      if (!e || !e.name) return;
      var i = list.findIndex(function (a) { return a.name === e.name; });
      if (i >= 0 && list[i].admin) {
        if (e.salt && e.hash && !e.deleted) { list[i].salt = e.salt; list[i].hash = e.hash; }
        return;
      }
      if (e.deleted) { if (i >= 0) list.splice(i, 1); return; }
      var rec = { name: e.name, role: e.role === "담당자" ? "담당자" : "실무자", salt: e.salt, hash: e.hash, disabled: !!e.disabled };
      if (i >= 0) list[i] = rec; else list.push(rec);
    });
    return list;
  }
  /* 전체 계정 목록: 내장 + 사이트 파일(accounts.json) + 이 브라우저의 변경분 */
  /* 서비스 워커: 사이트 파일 수정이 10분 캐시 없이 바로 보이게 한다 */
  try { if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register(new URL("../sw.js", document.currentScript ? document.currentScript.src : location.href).href).catch(function () {}); } catch (e) {}
  var API_ACC = "https://api.github.com/repos/kyhgrners-cloud/env-grant-monitor/contents/docs/data/accounts.json?ref=main";
  /* 계정 파일: 저장소에서 바로 읽어(배포 대기 없이 즉시 반영) 실패하면 사이트 파일을 쓴다 */
  function fetchAccFile() {
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 4000);
    return fetch(API_ACC, { cache: "no-store", headers: { Accept: "application/vnd.github.raw+json" }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(t); if (!r.ok) throw 0; return r.json(); })
      .catch(function () { clearTimeout(t); return fetch("data/accounts.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : { accounts: [] }; }); })
      .catch(function () { return { accounts: [] }; });
  }
  window.gfAccounts = function (opts) {
    opts = opts || {};
    return fetchAccFile()
      .then(function (j) {
        var site = merge(BUILTIN, j.accounts || []);
        return opts.siteOnly ? site : merge(site, localExtra());
      });
  };
  window.gfSetLocalAccounts = function (arr) { if (arr && arr.length) localStorage.setItem(LOCAL_K, JSON.stringify(arr)); else localStorage.removeItem(LOCAL_K); };
  window.gfLocalAccounts = localExtra;
  window.gfBuiltin = function () { return BUILTIN.map(function (x) { return Object.assign({}, x); }); };
  window.gfNewSalt = function () { var a = new Uint8Array(8); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return b.toString(16).padStart(2, "0"); }).join(""); };
  window.gfHash = function (salt, pw) { return sha256hex(salt + pw); };

  function sha256hex(text) {
    var data = new TextEncoder().encode(text);
    return crypto.subtle.digest("SHA-256", data).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return b.toString(16).padStart(2, "0");
      }).join("");
    });
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.name || !s.t || Date.now() - s.t > MAX_AGE) return null;
      s.admin = s.admin === true || s.name === ADMIN_NAME && s.role === "실무자" && s.admin !== false;
      return s;
    } catch (e) { return null; }
  }

  window.gfUser = load;

  window.gfLogin = function (name, password) {
    name = (name || "").trim();
    return window.gfAccounts().then(function (list) {
      var acc = list.find(function (x) { return x.name === name; });
      if (!acc || acc.disabled) return false;
      return sha256hex(acc.salt + password).then(function (hex) {
        if (hex !== acc.hash) return false;
        localStorage.setItem(KEY, JSON.stringify({ name: acc.name, role: acc.role, admin: !!acc.admin, t: Date.now() }));
        return true;
      });
    });
  };

  window.gfLogout = function () {
    localStorage.removeItem(KEY);
    location.replace("start.html");
  };

  // 로그인 페이지 밖에서 호출: 세션이 없으면 초기 화면으로 보낸다.
  window.gfGuard = function () {
    if (!load()) location.replace("start.html");
  };
})();
