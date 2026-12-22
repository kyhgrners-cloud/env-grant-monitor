/* 공통 사이드바 렌더러 — 모든 페이지가 공유한다.
   사용법: <aside class="sidebar" id="sidebar"></aside> 를 두고 이 파일을 로드.
   메뉴를 바꾸려면 아래 PAGES 배열만 수정하면 된다. */
(function () {
  // [href, 아이콘, 이름, (선택) 같은 메뉴로 취급할 다른 페이지들]  /  {group, items} = 묶음 메뉴
  const PAGES = [
    ["home.html", "🏠", "홈"],
    ["index.html", "🔍", "파인더"],
    { group: "프로젝트 관리", items: [
      ["apply.html", "📝", "신청"],
      ["run.html", "📊", "수행"],
    ] },
    // {fold} = 눌러서 펼치는 메뉴. 항목은 [href, 이름, (선택) 같은 메뉴로 취급할 다른 페이지들]
    { fold: "지도 관리", ic: "📍", items: [
      ["map-manage.html", "R&D 지도", ["manage.html"]],
      ["epd.html", "EPD 지도"],
      ["plastic.html", "폐플라스틱 순환지도"],
    ] },
  ];
  // 관리자(김영화)에게만 보이는 메뉴
  const _u = window.gfUser && window.gfUser();
  if (_u && _u.admin) PAGES.push(["admin.html", "🛠️", "관리자"]);
  const el = document.getElementById("sidebar");
  if (!el) return;
  const cur = (location.pathname.split("/").pop() || "index.html");
  const link = (sub) => ([href, ic, label, alias]) => {
    const on = href === cur || (alias || []).includes(cur);
    return `<a href="${href}" class="${sub ? "sub " : ""}${on ? "on" : ""}"` +
      `${href.startsWith("https://") ? ' target="_blank" rel="noopener"' : ""}>` +
      `<span class="ic">${ic}</span>${label}</a>`;
  };
  el.innerHTML = `
    <div class="sb-logo"><a href="home.html"><span class="sb-brand">
      <span class="l1">G<b> · </b>PM</span>
      <span class="l2">GREEN PROJECT MANAGEMENT</span></span></a></div>
    <div class="sb-cap">파인더 · 지도 · 프로젝트</div>
    <nav class="sb-nav">
      ${PAGES.map((p) => {
        if (p.fold) {
          const open = p.items.some(([h, , al]) => h === cur || (al || []).includes(cur));
          return `<div class="sb-group${open ? " open" : ""}">` +
            `<button type="button" class="sb-gbtn${open ? " on" : ""}" aria-expanded="${open}">` +
            `<span class="ic">${p.ic}</span>${p.fold}<span class="car">▾</span></button>` +
            `<div class="sb-sub">${p.items.map(([h, l, al]) =>
              `<a href="${h}" class="${h === cur || (al || []).includes(cur) ? "on" : ""}">${l}</a>`).join("")}</div></div>`;
        }
        return p.group
          ? `<div class="sb-grp">${p.group}</div>` + p.items.map(link(true)).join("")
          : link(false)(p);
      }).join("")}
    </nav>
    <div class="sb-user" id="sbUser"></div>
    <div class="sb-foot">마지막 갱신<b id="sbUpdated">—</b></div>`;
  el.querySelectorAll(".sb-gbtn").forEach((b) => {
    b.onclick = () => {
      const g = b.parentElement, o = !g.classList.contains("open");
      g.classList.toggle("open", o);
      b.setAttribute("aria-expanded", o);
    };
  });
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
  // 그린봇(우측 하단 AI 도우미)은 사이드바가 있는 모든 화면에 붙는다
  if (!window.GreenBot) {
    const bs = document.createElement("script");
    bs.src = (document.currentScript ? document.currentScript.src.replace(/shell\.js.*$/, "") : "assets/") + "bot.js?v=20261225";
    document.body.appendChild(bs);
  }
})();
