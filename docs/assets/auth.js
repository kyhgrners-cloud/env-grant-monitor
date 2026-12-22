/* GREENers-R&D Finder 담당자 로그인 (정적 사이트용 간이 인증).
 * 비밀번호는 솔트+SHA-256 해시로만 저장한다. 공개 저장소이므로
 * 이 잠금은 "접근 구분"용이지 기밀 보호 수단이 아니다. */
(function () {
  "use strict";

  var KEY = "gf-auth-v1";
  var MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7일

  var ACCOUNTS = [
    { name: "김영화", role: "실무자",
      salt: "64024174d1f10003",
      hash: "9f9b898581d03fc455e022efaca3770de136850a7773a02b3160bf44ed4f2bad" },
    { name: "담당자", role: "담당자",
      salt: "2ea73e1cc48c3250",
      hash: "cf7e00760e609ac81401f95df6e3566f5935a4cb628c0efa151086a62290ec3c" },
    { name: "홍길동", role: "실무자",
      salt: "d105ebcd766fbd5c",
      hash: "0bc161094bf3b6bb15b2edf79b9051c747db3a48406ee4308d2da7ecc5be86cf" },
  ];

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
      return s;
    } catch (e) { return null; }
  }

  window.gfUser = load;

  window.gfLogin = function (name, password) {
    name = (name || "").trim();
    var acc = null;
    for (var i = 0; i < ACCOUNTS.length; i++) {
      if (ACCOUNTS[i].name === name) { acc = ACCOUNTS[i]; break; }
    }
    if (!acc) return Promise.resolve(false);
    return sha256hex(acc.salt + password).then(function (hex) {
      if (hex !== acc.hash) return false;
      localStorage.setItem(KEY, JSON.stringify({ name: acc.name, role: acc.role, t: Date.now() }));
      return true;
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
