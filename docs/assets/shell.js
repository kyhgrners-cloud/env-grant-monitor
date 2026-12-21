/* 공통 사이드바 렌더러 — 모든 페이지가 공유한다.
   사용법: <aside class="sidebar" id="sidebar"></aside> 를 두고 이 파일을 로드.
   메뉴를 바꾸려면 아래 PAGES 배열만 수정하면 된다. */
(function () {
  const PAGES = [
    ["home.html", "🏠", "홈"],
    ["index.html", "🔍", "파인더"],
    ["manage.html", "🗂️", "리스트 관리"],
    ["map-manage.html", "📍", "지도 관리"],
    // 접근 코드로 잠긴 별도 사이트라 새 탭으로 연다. 데이터는 이 공개 저장소에 넣지 않는다.
    ["https://c-epd-map.vercel.app/", "🏗️", "EPD 지도 ↗"],
  ];
  const el = document.getElementById("sidebar");
  if (!el) return;
  const cur = (location.pathname.split("/").pop() || "index.html");
  el.innerHTML = `
    <div class="sb-logo"><a href="home.html"><span class="sb-brand">
      <span class="l1">G<b> · </b>PM</span>
      <span class="l2">GREEN PROJECT MANAGEMENT</span></span></a></div>
    <div class="sb-cap">파인더 · 지도 · 프로젝트</div>
    <nav class="sb-nav">
      ${PAGES.map(([href, ic, label]) =>
        `<a href="${href}" class="${href === cur ? "on" : ""}"` +
        `${href.startsWith("https://") ? ' target="_blank" rel="noopener"' : ""}>` +
        `<span class="ic">${ic}</span>${label}</a>`).join("")}
    </nav>
    <div class="sb-user" id="sbUser"></div>
    <div class="sb-foot">마지막 갱신<b id="sbUpdated">—</b></div>`;
  if (window.gfUser) {
    const u = window.gfUser();
    if (u) {
      document.getElementById("sbUser").innerHTML =
        `<span>${u.name} (${u.role})</span> <a href="#" id="sbLogout">로그아웃</a>`;
      document.getElementById("sbLogout").onclick =
        (e) => { e.preventDefault(); window.gfLogout(); };
    }
  }
  fetch("data/announcements.json?t=" + Date.now())
    .then(r => r.json())
    .then(d => {
      const t = d.meta && d.meta.generated_at;
      if (t) document.getElementById("sbUpdated").textContent = t;
    })
    .catch(() => {});
})();
