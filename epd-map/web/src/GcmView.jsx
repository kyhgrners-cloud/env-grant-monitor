// 그리너스 EPD 컨설팅 실적: 개요 + 프로젝트 · 담당자 · 고객사·갱신 · 연결 확인.
// 자료(/api/gcm)는 내 PC 전용이다(담당자 이름 포함). 온라인판에서는 이 화면이 나오지 않는다.
// 색은 인증 현황과 같은 원칙: 녹색 한 계열, 강조 하나만 짙게. Dashboard.jsx와 서로 가져다 쓰므로
// 모듈 최상위에서 Dashboard의 값을 읽지 않는다(순환 import).
import { useMemo, useState } from 'react';
import { downloadCsv, fmt, REGIONS, ymd } from './lib.js';
import { Card, Donut, Em, Legend } from './Dashboard.jsx';
import { Pin } from './parts.jsx';
import { useTip } from './StatsView.jsx';
import { byMonth, byStaff, byYear, CONF_LABEL, filterProjects, gcmKpis, GSTATUS, GSTATUS_LABEL, HOW_LABEL, KIND_LABEL, marketShare, renewals, SCOPE_LABEL, statusCounts, SUBS, tally } from './gcm.js';

export const GTABS = [['overview', '개요'], ['projects', '프로젝트'], ['staff', '담당자'], ['clients', '고객사·갱신'], ['link', '연결 확인']];
const K = { main: '#1d7a5a', main2: '#4f9a77', soft: '#9fc7b2', mute: '#cfdcd5', mute2: '#e3ebe7', gray: '#8a9a92', accent: '#e8962a' };
const HATCH = 'repeating-linear-gradient(135deg, #fff 0 3px, #aebab4 3px 5px)'; // 진행·예정(아직 안 끝남)
const SUB_COLOR = { 신규: K.main, 전환: K.main2, 갱신: K.soft, 기타: K.mute };
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const ymOf = (d) => (d ? d.slice(0, 7).replace('-', '.') : '–');
/** 인증 종류: 환경성적·저탄소가 적혀 있으면 그것, 아니면 컨설팅 종류 */
const typeText = (p) => (p.scope ? SCOPE_LABEL[p.scope] : KIND_LABEL[p.kind]);

export default function GcmView({ db, g, gerr, sub, onOpen }) {
  const tab = GTABS.some((t) => t[0] === sub) ? sub : 'overview';
  if (!g) {
    return (
      <main className="page stats-page dash">
        <section className="dhero gcmhero"><div><h1>그리너스 EPD 컨설팅 실적</h1><p>{gerr ? `${gerr}` : '컨설팅 관리 자료를 불러오는 중입니다'}</p>{gerr && <p className="note">이 화면은 그리너스 내부 관리 엑셀을 쓰므로 내 PC(start.bat)에서만 열립니다.</p>}</div></section>
      </main>
    );
  }
  return (
    <main className="page stats-page dash gcm">
      <section className="dhero gcmhero">
        <div>
          <h1>그리너스 EPD 컨설팅 실적</h1>
          <p>관리 엑셀 '{g.meta.sheet}'의 프로젝트 {fmt(g.projects.length, 0)}건을 환경성적표지 유효인증 목록({ymd(db.meta.asOf)})과 이어 정리했습니다.</p>
          <p className="gpriv">내 PC 전용 · 담당자 이름 포함 · 온라인판에 올리지 않음 · 자료 {g.meta.file}</p>
        </div>
        <img src="/img/dashboard-hero.jpg" alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
      </section>
      <div className="tabrow">
        <nav className="subtabs" aria-label="컨설팅 실적 세부 페이지">{GTABS.map(([k, l]) => <a key={k} href={`#gcm/${k}`} aria-current={tab === k ? 'page' : undefined}>{l}</a>)}</nav>
      </div>
      {tab === 'overview' && <Overview db={db} g={g} />}
      {tab === 'projects' && <ProjectsPage db={db} g={g} onOpen={onOpen} />}
      {tab === 'staff' && <StaffPage g={g} />}
      {tab === 'clients' && <ClientsPage db={db} g={g} onOpen={onOpen} />}
      {tab === 'link' && <LinkPage db={db} g={g} />}
      <p className="sources">자료: {g.meta.file} '{g.meta.sheet}' 시트(만든 때 {ymd(g.meta.builtAt?.slice(0, 10))}) · 환경성적표지 유효인증 제품목록(한국환경산업기술원, {ymd(db.meta.asOf)}). 취득월은 완료 건의 '목표인증 취득월' 칸입니다. 에코스퀘어 계정·실무자 연락처·견적·계약 열은 읽지 않습니다.</p>
    </main>
  );
}

// ───────── 인증 현황에 넣는 조각 ─────────

/** 인증 현황 개요: 지금 유효한 건설자재 인증 중 그리너스 수행 비중 */
export function GcmStrip({ g, db, share }) {
  const k = gcmKpis(g, db);
  const rm = share.regions.reduce((a, r) => ({ plants: a.plants + r.plants, mine: a.mine + r.mine }), { plants: 0, mine: 0 });
  const allCo = new Set(db.products.filter((p) => !p.expired).map((p) => p.company)).size;
  const items = [['인증 제품', k.mine, k.valid, '종'], ['레미콘 인증 공장', rm.mine, rm.plants, '곳'], ['인증 기업', k.mineCompanies, allCo, '개사']];
  return (
    <section className="sharestrip gcmstrip">
      <div className="ss-head">
        <span className="eyebrow">그리너스 수행 인증 · 내 PC 자료</span>
        <h2>지금 유효한 건설자재 인증 {fmt(k.valid, 0)}종 중 <Em>{fmt(k.mine, 0)}종({fmt(k.share * 100, 1)}%)</Em>을 그리너스가 수행</h2>
        <p className="dsub">관리 엑셀의 완료 프로젝트를 기업명·지역·제품군·취득 시기로 인증 목록과 이어 추정했습니다. <a href="#gcm/link">연결 근거</a> · <a href="#gcm">컨설팅 실적 →</a></p>
      </div>
      <div className="ss-meters">{items.map(([l, a, b, u]) => (
        <div key={l}><span>{l}</span><b>{fmt(pct(a, b), 0)}<small>%</small></b><i><em style={{ width: `${pct(a, b)}%` }} /></i><p>{fmt(a, 0)}{u} / {fmt(b, 0)}{u}</p></div>
      ))}</div>
    </section>
  );
}

/** 연도별 완료(신규·전환·갱신) + 진행·예정(점선) */
export function YearBars({ g }) {
  const tip = useTip();
  const rows = byYear(g);
  const max = Math.max(1, ...rows.map((r) => r.done + r.open));
  const subs = [...SUBS, '기타'];
  return (
    <div className="ybars-wrap" ref={tip.ref} onMouseLeave={tip.hide}>
      <Legend items={[['신규', SUB_COLOR.신규], ['전환(환경성적→저탄소)', SUB_COLOR.전환], ['갱신', SUB_COLOR.갱신], ['진행·예정(목표 연도)', HATCH]]} />
      <div className="ybars">{rows.map((r) => (
        <div key={r.year} onMouseMove={(e) => tip.move(e, <><b>{r.year}년 · 완료 {r.done}건</b>{subs.filter((t) => r[t]).map((t) => <span key={t}>{t} {r[t]}건</span>)}<span>인증 제품(제품수 합) {fmt(r.products, 0)}종</span>{r.open > 0 && <span>진행·예정 {r.open}건</span>}</>)}>
          <b>{r.done || ''}{r.open > 0 && <em>+{r.open}</em>}</b>
          <div className="ystack" style={{ height: `${((r.done + r.open) / max) * 100}%` }}>
            {r.open > 0 && <i className="open" style={{ flexGrow: r.open }} />}
            {subs.slice().reverse().map((t) => r[t] > 0 && <i key={t} style={{ flexGrow: r[t], background: SUB_COLOR[t] }} />)}
          </div>
          <span>{r.year}</span>
        </div>))}
        {tip.el}
      </div>
    </div>
  );
}

// ───────── 개요 ─────────

function Kpis({ k, g }) {
  const overdue = g.projects.filter((p) => p.overdue).length;
  const tiles = [
    [fmt(k.done, 0), '건', '완료 프로젝트', `${k.firstYear}년부터 · ${k.year}년 ${k.thisYear}건`],
    [fmt(k.certified, 0), '종', '인증 취득 제품', '완료 건의 제품수 합(과거 인증 포함)'],
    [fmt(k.doneClients, 0), '개사', '고객사', `진행·보류 포함 ${fmt(k.clients, 0)}개사`],
    [fmt(k.share * 100, 1), '%', '유효 건설자재 인증 중 수행', `${fmt(k.mine, 0)}종 / ${fmt(k.valid, 0)}종`, true],
    [fmt(k.open, 0), '건', '진행·예정', overdue ? `목표월 지난 것 ${overdue}건` : `착수→취득 중앙값 ${k.leadMedian ?? '–'}개월`],
  ];
  return <div className="kpis2">{tiles.map(([v, u, l, s, hi]) => <div key={l} className={hi ? 'hi' : ''}><span>{l}</span><b>{v}<small>{u}</small></b><em>{s}</em></div>)}</div>;
}

function Overview({ db, g }) {
  const k = useMemo(() => gcmKpis(g, db), [g, db]);
  const share = useMemo(() => marketShare(g, db), [g, db]);
  const years = useMemo(() => byYear(g), [g]);
  const staff = useMemo(() => byStaff(g), [g]);
  const ren = useMemo(() => renewals(g, db, 12), [g, db]);
  const done = g.projects.filter((p) => p.status === 'done');
  const fam = tally(done, (p) => p.familyLabel);
  const firstY = years.find((r) => r.done), lastFull = years.filter((r) => r.done && r.year < g.now.slice(0, 4)).pop();
  const rm = share.fam.find((f) => f.id === 'remicon');
  return (
    <>
      <Kpis k={k} g={g} />
      <div className="row2">
        <Card eyebrow="연도별 완료 프로젝트" title={<>{firstY?.year}년 {firstY?.done}건 → {lastFull?.year}년 <Em>{lastFull?.done}건</Em>{firstY?.done ? ` (${fmt(lastFull.done / firstY.done, 1)}배)` : ''}</>} sub="완료 건은 취득월, 진행·예정은 목표 취득월 기준">
          <YearBars g={g} />
        </Card>
        <Card eyebrow="지금 유효한 인증 중 그리너스 수행 비중" title={<>레디믹스트 콘크리트 인증의 <Em>{fmt((rm?.share ?? 0) * 100, 0)}%</Em>를 그리너스가 수행</>} sub="제품군 분류별 유효 인증 제품 수(회색)와 그중 그리너스 수행(녹색)">
          <ShareBars share={share} />
        </Card>
      </div>
      <div className="row2">
        <Card eyebrow="월별 취득과 앞으로의 일정" title={<>최근 24개월 완료 <Em>{byMonth(g).filter((r) => !r.future).reduce((a, r) => a + r.done, 0)}건</Em> · 앞으로 12개월 목표 {byMonth(g).filter((r) => r.future).reduce((a, r) => a + r.open, 0)}건</>} more="진행 목록 →" onMore={() => { location.hash = 'gcm/projects'; }}>
          <MonthBars g={g} />
        </Card>
        <Card eyebrow="제품군 분류 · 완료 프로젝트" title={<><Em>{fam[0]?.key}</Em>가 완료 프로젝트의 {pct(fam[0]?.done ?? 0, done.length)}%</>}>
          <FamDonut rows={fam} total={done.length} db={db} />
        </Card>
      </div>
      <div className="row2">
        <Card eyebrow="담당자별 실적" title={<><Em>{staff[0]?.name}</Em> 완료 {staff[0]?.done}건 · 최근 12개월은 {[...staff].sort((a, b) => b.recent - a.recent)[0]?.name} {[...staff].sort((a, b) => b.recent - a.recent)[0]?.recent}건</>} more="자세히 →" onMore={() => { location.hash = 'gcm/staff'; }}>
          <StaffBars rows={staff.slice(0, 10)} />
        </Card>
        <Card eyebrow="상태 · 인증유형" title={<>타업체로 넘어간 건 {k.lost}건 · 보류 {k.hold}건 · 취소 {k.cancel}건</>}>
          <StatusMix g={g} />
        </Card>
      </div>
      <Card eyebrow="갱신 기회 · 앞으로 12개월 안에 끝나는 그리너스 수행 인증" title={<>{ren.length}개사 · 인증 제품 <Em>{ren.reduce((a, r) => a + r.products.length, 0)}종</Em>이 만료 예정, 이 중 {ren.filter((r) => !r.open).length}개사는 진행 중인 프로젝트가 없음</>} more="전체 보기 →" onMore={() => { location.hash = 'gcm/clients'; }}>
        <RenewTable rows={ren.slice(0, 8)} compact />
      </Card>
    </>
  );
}

function ShareBars({ share }) {
  const max = Math.max(1, ...share.fam.map((f) => f.n));
  return (
    <div className="gshare">
      <ul className="gsbars">{share.fam.map((f, i) => (
        <li key={f.id} className={i === 0 ? 'lead' : ''} title={`${f.label}: 유효 인증 ${f.n}종 중 그리너스 수행 ${f.mine}종(${f.companies}개사)`}>
          <span><Pin family={f.family} size={14} /> {f.label}</span>
          <div><i className="all" style={{ width: `${(f.n / max) * 100}%` }}><i className="mine" style={{ width: `${f.n ? (f.mine / f.n) * 100 : 0}%` }} /></i></div>
          <b>{fmt(f.mine, 0)}<small>/{fmt(f.n, 0)}종</small> <em>{fmt(f.share * 100, 0)}%</em></b>
        </li>))}</ul>
      <div className="callout grow-end">
        <b>레미콘 권역별 인증 공장 중 그리너스 수행</b>
        <div className="greg">{share.regions.filter((r) => r.plants).map((r) => <span key={r.id} title={REGIONS.find((x) => x.id === r.id)?.hint}><em>{r.id}</em><b>{pct(r.mine, r.plants)}%</b><small>{r.mine}/{r.plants}곳</small></span>)}</div>
      </div>
    </div>
  );
}

function MonthBars({ g }) {
  const tip = useTip();
  const rows = byMonth(g);
  const max = Math.max(1, ...rows.map((r) => r.done + r.open));
  return (
    <div className="mbars2-wrap" ref={tip.ref} onMouseLeave={tip.hide}>
      <Legend items={[['완료(취득월)', K.main2], ['진행·예정(목표월)', HATCH], ['이번 달', K.accent]]} />
      <div className="mbars2">{rows.map((r) => (
        <div key={r.m} className={`${r.future ? 'fut' : ''} ${r.now ? 'now' : ''}`} onMouseMove={(e) => tip.move(e, <><b>{r.m.replace('-', '.')}</b>{r.done > 0 && <span>완료 {r.done}건</span>}{r.open > 0 && <span>진행·예정 {r.open}건</span>}{!r.done && !r.open && <span>없음</span>}</>)}>
          <div className="mst" style={{ height: `${((r.done + r.open) / max) * 100}%` }}>{r.open > 0 && <i className="open" style={{ flexGrow: r.open }} />}{r.done > 0 && <i style={{ flexGrow: r.done }} />}</div>
          <span>{r.m.endsWith('-01') ? `${r.m.slice(2, 4)}년` : ''}</span>
        </div>))}
        {tip.el}
      </div>
    </div>
  );
}

function FamDonut({ rows, total, db }) {
  const [hov, setHov] = useState(null);
  const GR = ['#7f9189', '#9fb0a8', '#b9c6c0', '#cdd7d2', '#dde5e1', '#c4cec9', '#aebab4'];
  const data = rows.map((r, i) => ({ label: r.key, value: r.done, color: i === 0 ? K.main : GR[(i - 1) % GR.length], r }));
  const h = hov === null ? data[0] : data[hov];
  const famOf = (label) => db.families.find((f) => f.label === label);
  return (
    <div className="famdonut">
      <Donut data={data} active={hov} onHover={setHov} center={[`${pct(h?.value ?? 0, total)}%`, (h?.label || '').length > 9 ? `${h.label.slice(0, 9)}…` : h?.label]} />
      <table className="ltable"><tbody>{data.map((x, i) => (
        <tr key={x.label} className={`${i === 0 ? 'lead' : ''} ${hov === i ? 'on' : ''}`} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)}>
          <td><i style={{ background: x.color }} /></td><td>{famOf(x.label) && <Pin family={famOf(x.label)} size={14} />} {x.label}</td><td className="num">{x.value}건</td><td className="num pc">{fmt(x.r.products, 0)}종</td>
        </tr>))}</tbody></table>
    </div>
  );
}

function StaffBars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.done + r.open));
  return (
    <div className="grow">
      <Legend items={[['완료', K.main], ['최근 12개월 완료', K.main2], ['진행·예정', HATCH]]} />
      <ul className="stbars">{rows.map((r, i) => (
        <li key={r.name} className={i === 0 ? 'lead' : ''} title={`${r.name}: 완료 ${r.done}건(최근 12개월 ${r.recent}건) · 진행·예정 ${r.open}건 · 주 제품군 ${r.main}`}>
          <b>{r.name}</b>
          <div><i className="old" style={{ width: `${((r.done - r.recent) / max) * 100}%` }} /><i className="rec" style={{ width: `${(r.recent / max) * 100}%` }} /><i className="open" style={{ width: `${(r.open / max) * 100}%` }} /></div>
          <span>{r.done}<small>건</small>{r.open > 0 && <em> +{r.open}</em>}</span>
        </li>))}</ul>
      <p className="note">공동 담당은 담당자마다 셉니다. 진행·예정은 '진행중'·'진행중(예정)' 상태.</p>
    </div>
  );
}

function StatusMix({ g }) {
  const st = statusCounts(g);
  const max = Math.max(1, ...st.map((r) => r.n));
  const done = g.projects.filter((p) => p.status === 'done');
  const kinds = tally(g.projects, (p) => KIND_LABEL[p.kind]);
  const scopes = tally(done.filter((p) => p.kind === 'epd'), (p) => SCOPE_LABEL[p.scope]);
  const subs = tally(done, (p) => p.subMain);
  return (
    <div className="smix grow">
      <ul className="hbars">{st.map((r, i) => <li key={r.id} className={i === 0 ? 'lead' : ''}><span>{r.label}</span><div><i style={{ width: `${(r.n / max) * 100}%`, background: r.id === 'done' ? K.main : r.id === 'lost' ? K.accent : K.soft }} /></div><b>{r.n}건 · {pct(r.n, g.projects.length)}%</b></li>)}</ul>
      <div className="smini">
        <div><span>완료 건 영향범주</span>{scopes.map((r) => <p key={r.key}>{r.key}<b>{r.done}</b></p>)}</div>
        <div><span>완료 건 세부유형</span>{subs.map((r) => <p key={r.key}>{r.key}<b>{r.done}</b></p>)}</div>
        <div><span>컨설팅 종류(전체)</span>{kinds.map((r) => <p key={r.key}>{r.key}<b>{r.n}</b></p>)}</div>
      </div>
    </div>
  );
}

function RenewTable({ rows, compact, onOpen }) {
  if (!rows.length) return <p className="note">앞으로 12개월 안에 끝나는 그리너스 수행 인증이 없습니다.</p>;
  return (
    <div className="table-wrap flat"><table className="dtable gtable">
      <thead><tr><th>기업</th><th className="num">만료 제품</th><th>가장 빠른 만료</th><th className="num">공장</th><th>이전 담당</th><th>진행 중 프로젝트</th>{!compact && onOpen && <th></th>}</tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.key} className={r.open ? '' : 'todo'}>
          <td><b>{r.company}</b></td>
          <td className="num">{r.products.length}<span className="dim">{r.low ? ` (저탄소 ${r.low})` : ''}</span></td>
          <td className="nowrap">{ymd(r.first)}</td>
          <td className="num">{r.sites}</td>
          <td>{r.staff.join('·') || '–'}</td>
          <td>{r.open ? <span className="pill ok">{r.openProjects.map((p) => `${p.subRaw || p.subMain} ${p.target ? ymOf(p.target) : '목표 미정'}`).join(', ')}</span> : <span className="pill todo">없음 · 연락 필요</span>}</td>
          {!compact && onOpen && <td><button className="link" onClick={() => onOpen({ q: r.company })}>지도</button></td>}
        </tr>))}</tbody>
    </table></div>
  );
}

// ───────── 프로젝트 ─────────

const EMPTYF = { q: '', status: '', year: '', staff: '', family: '', region: '', sub: '', link: '' };
function ProjectsPage({ db, g, onOpen }) {
  const [f, setF] = useState(EMPTYF);
  const [open, setOpen] = useState(null);
  const [more, setMore] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const list = useMemo(() => filterProjects(g.projects, f).sort((a, b) => (b.target || b.start || '').localeCompare(a.target || a.start || '') || b.row - a.row), [g, f]);
  const years = [...new Set(g.projects.map((p) => p.year || p.target?.slice(0, 4)).filter(Boolean))].sort().reverse();
  const fams = [...new Set(g.projects.map((p) => p.family))];
  const shown = more ? list : list.slice(0, 200);
  const csv = () => downloadCsv('그리너스_EPD_컨설팅_프로젝트.csv',
    ['엑셀 행', '상태', '기업명(관리)', '인증 목록 기업명', '연결 확신도', '지역', '권역', '인증유형', '세부유형', '제품군(관리)', '제품군 분류', '제품수', '담당자', '착수일', '취득(목표)월', '현재 유효 인증 연결(종)', '상세제품'],
    list.map((p) => [p.row, GSTATUS_LABEL[p.status], p.company, p.epdCompany || '', p.match ? CONF_LABEL[p.match.conf] : '', p.areaText, p.region, p.typeRaw, p.subRaw, p.groupRaw, p.familyLabel, p.countRaw, p.staff.join(', '), p.start || '', p.target?.slice(0, 7) || '', p.current.length, p.productText]));
  const n = Object.values(f).filter(Boolean).length;
  return (
    <Card eyebrow="프로젝트 목록" title={<>{fmt(list.length, 0)}건{n ? ` (조건 ${n}개)` : ''} · 완료 {list.filter((p) => p.status === 'done').length} · 진행·예정 {list.filter((p) => p.open).length}</>} action={<div className="gact">{n > 0 && <button className="link" onClick={() => setF(EMPTYF)}>조건 지우기</button>}<button onClick={csv}>CSV 내려받기</button></div>}>
      <div className="gfilter">
        <input type="search" placeholder="기업명·지역·제품·담당자 검색" value={f.q} onChange={set('q')} />
        <select value={f.status} onChange={set('status')} aria-label="상태"><option value="">상태 전체</option>{GSTATUS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
        <select value={f.year} onChange={set('year')} aria-label="연도"><option value="">연도 전체</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
        <select value={f.staff} onChange={set('staff')} aria-label="담당자"><option value="">담당자 전체</option>{g.staffNames.sort((a, b) => a.localeCompare(b, 'ko')).map((s) => <option key={s}>{s}</option>)}</select>
        <select value={f.family} onChange={set('family')} aria-label="제품군 분류"><option value="">제품군 전체</option>{fams.map((id) => <option key={id} value={id}>{db.family[id]?.label || '기타·비건설'}</option>)}</select>
        <select value={f.region} onChange={set('region')} aria-label="권역"><option value="">권역 전체</option>{[...REGIONS.map((r) => r.id), '다권역', '해외', '미기재'].map((r) => <option key={r}>{r}</option>)}</select>
        <select value={f.sub} onChange={set('sub')} aria-label="세부유형"><option value="">신규·갱신·전환</option>{[...SUBS, '기타'].map((s) => <option key={s}>{s}</option>)}</select>
        <select value={f.link} onChange={set('link')} aria-label="인증 목록 연결"><option value="">연결 전체</option><option value="linked">유효 인증과 연결</option><option value="company">기업만 연결(인증 만료·전환)</option><option value="none">인증 목록에 없음</option></select>
      </div>
      <div className="table-wrap flat"><table className="dtable gtable">
        <thead><tr><th>상태</th><th>기업명</th><th>지역</th><th>인증</th><th>제품군</th><th className="num">제품수</th><th>담당자</th><th>착수</th><th>취득(목표)</th><th>유효 인증</th></tr></thead>
        <tbody>{shown.map((p) => (
          <ProjectRow key={p.id} p={p} db={db} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onOpen={onOpen} />
        ))}</tbody>
      </table></div>
      {list.length > shown.length && <button className="link" onClick={() => setMore(true)}>나머지 {list.length - shown.length}건 더 보기</button>}
    </Card>
  );
}

function ProjectRow({ p, db, open, onToggle, onOpen }) {
  const prods = p.current.map((id) => db.productMap.get(id)).filter(Boolean);
  const past = p.products.filter((id) => !p.current.includes(id)).map((id) => db.productMap.get(id)).filter(Boolean);
  return (
    <>
      <tr className={`${open ? 'on' : ''} st-${p.status}`} onClick={onToggle}>
        <td><span className={`pill s-${p.status}`}>{GSTATUS_LABEL[p.status]}</span>{p.overdue && <span className="pill late" title="목표 취득월이 지났습니다">기한</span>}</td>
        <td><b>{p.company}</b>{p.epdCompany && p.epdCompany !== p.company && <small className="dim block">{p.epdCompany}</small>}</td>
        <td className="nowrap">{p.areaText.length > 14 ? `${p.areaText.slice(0, 14)}…` : p.areaText || '–'}</td>
        <td className="nowrap">{typeText(p)} <span className="dim">{p.subRaw}</span></td>
        <td>{p.groupLabel || p.groupRaw || '–'}</td>
        <td className="num">{p.countRaw || '–'}</td>
        <td className="nowrap">{p.staff.join('·') || '–'}</td>
        <td className="nowrap">{ymOf(p.start)}</td>
        <td className="nowrap">{ymOf(p.target)}</td>
        <td className="num">{prods.length ? <b className="em">{prods.length}종</b> : past.length ? <span className="dim" title="이 인증들은 뒤의 갱신·변경 프로젝트로 이어졌습니다">이어짐 {past.length}</span> : p.epdCompany ? <span className="dim">기업만</span> : <span className="dim">–</span>}</td>
      </tr>
      {open && <tr className="gdetail"><td colSpan={10}>
        <div className="gdgrid">
          <dl>
            <dt>관리 엑셀</dt><dd>{p.row}행 · 순번 {p.seq ?? '–'} · 상태 '{p.statusRaw}' · 인증유형 '{p.typeRaw}'</dd>
            <dt>제품군</dt><dd>{p.groupRaw || '–'} → {p.groupLabel || '분류 안 됨'}</dd>
            {p.productText && <><dt>상세제품</dt><dd className="pre">{p.productText}</dd></>}
            <dt>인증 목록 기업</dt><dd>{p.epdCompany ? <>{p.epdCompany} <span className="pill c">{CONF_LABEL[p.match.conf]}</span> <span className="dim">{p.match.why.join(' · ')}</span> <button className="link" onClick={() => onOpen({ q: p.epdCompany })}>지도에서 보기</button></> : '찾지 못함(인증 만료·비건설자재·이름 차이)'}</dd>
            {p.lead !== null && <><dt>소요 기간</dt><dd>착수 {ymd(p.start)} → 취득 {ymOf(p.target)} · {p.lead}개월</dd></>}
          </dl>
          {prods.length > 0 && <div><b>이 프로젝트로 보이는 현재 유효 인증 {prods.length}종</b><ul className="glist">{prods.map((x) => <li key={x.id}><span>{x.product}</span><em>{x.scope === '저탄소제품' ? '저탄소' : '환경성적'} · {x.certType}</em><time>{ymd(x.start)}~{ymd(x.end)}</time></li>)}</ul></div>}
          {past.length > 0 && <div><b>이후 다른 프로젝트로 이어진 인증 {past.length}종</b><ul className="glist dim">{past.slice(0, 12).map((x) => <li key={x.id}><span>{x.product}</span><time>{ymd(x.start)}</time></li>)}</ul></div>}
        </div>
      </td></tr>}
    </>
  );
}

// ───────── 담당자 ─────────

function StaffPage({ g }) {
  const rows = useMemo(() => byStaff(g), [g]);
  const [sel, setSel] = useState(rows[0]?.name || '');
  const ps = g.projects.filter((p) => p.staff.includes(sel));
  const yrs = byYear({ ...g, projects: ps });
  const ymax = Math.max(1, ...yrs.map((r) => r.done));
  const openPs = ps.filter((p) => p.open).sort((a, b) => (a.target || '9').localeCompare(b.target || '9'));
  const recent = ps.filter((p) => p.status === 'done').sort((a, b) => (b.target || '').localeCompare(a.target || '')).slice(0, 12);
  return (
    <>
      <Card eyebrow="담당자별 실적" title="행을 누르면 아래에 그 담당자의 연도별 완료와 진행 중인 프로젝트가 나옵니다">
        <div className="table-wrap flat"><table className="dtable">
          <thead><tr><th>담당자</th><th className="num">완료</th><th className="num">최근 12개월</th><th className="num">진행·예정</th><th className="num">목표월 지남</th><th className="num">인증 제품(합)</th><th className="num">단독 담당</th><th>주 제품군</th><th>첫 취득</th><th>최근 취득</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.name} className={sel === r.name ? 'on' : ''} onClick={() => setSel(r.name)}><td><b>{r.name}</b></td><td className="num">{r.done}</td><td className="num">{r.recent}</td><td className="num">{r.open}</td><td className="num">{r.overdue || ''}</td><td className="num">{fmt(r.products, 0)}</td><td className="num">{pct(r.solo, r.n)}%</td><td>{r.main}</td><td className="nowrap">{ymOf(r.first)}</td><td className="nowrap">{ymOf(r.last)}</td></tr>)}</tbody>
        </table></div>
        <p className="note">담당자 칸에 여러 명이 적힌 프로젝트는 각자에게 셉니다. 단독 담당 = 혼자 맡은 프로젝트 비율.</p>
      </Card>
      {sel && <div className="row2">
        <Card eyebrow={`${sel} · 연도별 완료`} title={<>완료 <Em>{ps.filter((p) => p.status === 'done').length}건</Em> · 진행·예정 {openPs.length}건</>}>
          <ul className="hbars">{yrs.map((r) => <li key={r.year}><span>{r.year}</span><div><i style={{ width: `${(r.done / ymax) * 100}%` }} /></div><b>{r.done}건{r.open ? ` · 예정 ${r.open}` : ''}</b></li>)}</ul>
          <div className="grow-end"><b className="smallh">최근 완료</b><ul className="glist">{recent.map((p) => <li key={p.id}><span>{p.company}</span><em>{typeText(p)} {p.subRaw}</em><time>{ymOf(p.target)}</time></li>)}</ul></div>
        </Card>
        <Card eyebrow={`${sel} · 진행·예정 프로젝트`} title={openPs.length ? <>목표월 순 {openPs.length}건</> : '진행 중인 프로젝트가 없습니다'}>
          <ul className="glist">{openPs.map((p) => <li key={p.id} className={p.overdue ? 'late' : ''}><span>{p.company} <small className="dim">{p.groupLabel || p.groupRaw}</small></span><em>{GSTATUS_LABEL[p.status]} · {typeText(p)} {p.subRaw}</em><time>{p.target ? `${ymOf(p.target)} 목표` : '목표 미정'}</time></li>)}</ul>
        </Card>
      </div>}
    </>
  );
}

// ───────── 고객사·갱신 ─────────

function ClientsPage({ db, g, onOpen }) {
  const [months, setMonths] = useState(12);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('last');
  const ren = useMemo(() => renewals(g, db, months), [g, db, months]);
  const clients = useMemo(() => [...g.clients.values()].filter((c) => !q || `${c.name} ${[...c.names].join(' ')}`.includes(q.trim()))
    .sort((a, b) => (sort === 'done' ? b.done - a.done : sort === 'current' ? b.current.length - a.current.length : (b.last || '').localeCompare(a.last || ''))), [g, q, sort]);
  const lost = g.projects.filter((p) => p.status === 'lost');
  return (
    <>
      <Card eyebrow="갱신 기회" title={<>앞으로 {months}개월 안에 끝나는 그리너스 수행 인증: {ren.length}개사 · {ren.reduce((a, r) => a + r.products.length, 0)}종</>} sub="유효기간 종료일 기준. 같은 고객에 진행·예정 프로젝트가 있으면 '진행 중'으로 표시합니다." action={<div className="seg small">{[6, 12, 24].map((m) => <button key={m} aria-pressed={months === m} onClick={() => setMonths(m)}>{m}개월</button>)}</div>}>
        <RenewTable rows={ren} onOpen={onOpen} />
      </Card>
      <Card eyebrow="고객사" title={<>{fmt(g.clients.size, 0)}개사 · 인증 목록과 연결 {[...g.clients.values()].filter((c) => c.epd).length}개사 · 지금 그리너스 수행 인증 보유 {[...g.clients.values()].filter((c) => c.current.length).length}개사</>} action={<div className="gact"><input type="search" placeholder="고객사 검색" value={q} onChange={(e) => setQ(e.target.value)} /><select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="정렬"><option value="last">최근 취득순</option><option value="done">완료 많은 순</option><option value="current">유효 인증 많은 순</option></select></div>}>
        <div className="table-wrap flat tall"><table className="dtable gtable">
          <thead><tr><th>고객사</th><th className="num">완료</th><th className="num">진행·예정</th><th>첫 취득</th><th>최근 취득</th><th className="num">유효 인증(수행)</th><th>담당자</th><th>관리 엑셀 이름</th><th></th></tr></thead>
          <tbody>{clients.map((c) => <tr key={c.key} className={c.lost ? 'lostrow' : ''}>
            <td><b>{c.name}</b>{c.lost && <span className="pill lost">타업체 이력</span>}</td><td className="num">{c.done}</td><td className="num">{c.open || ''}</td><td className="nowrap">{ymOf(c.first)}</td><td className="nowrap">{ymOf(c.last)}</td>
            <td className="num">{c.current.length ? <b className="em">{c.current.length}종</b> : c.epd ? <span className="dim">0</span> : <span className="dim">목록에 없음</span>}</td>
            <td>{[...c.staff].join('·')}</td><td className="dim">{[...c.names].slice(0, 3).join(', ')}{c.names.size > 3 ? ` 외 ${c.names.size - 3}` : ''}</td>
            <td>{c.epd && <button className="link" onClick={() => onOpen({ q: c.name })}>지도</button>}</td>
          </tr>)}</tbody>
        </table></div>
      </Card>
      {lost.length > 0 && <Card eyebrow="타업체로 넘어간 프로젝트" title={<>{lost.length}건 — 이 기업들의 이후 인증은 그리너스 수행으로 세지 않습니다</>}>
        <ul className="glist cols">{lost.map((p) => <li key={p.id}><span>{p.company}</span><em>{typeText(p)} {p.subRaw} · {p.groupLabel || p.groupRaw}</em><time>{p.staff.join('·')}</time></li>)}</ul>
      </Card>}
    </>
  );
}

// ───────── 연결 확인 ─────────

function LinkPage({ db, g }) {
  const [conf, setConf] = useState('');
  const pairs = useMemo(() => {
    const m = new Map();
    for (const p of g.projects) {
      if (!p.epdCompany) continue;
      const k = `${p.company}→${p.epdCompany}`;
      const r = m.get(k) ?? m.set(k, { k, company: p.company, epd: p.epdCompany, conf: p.match.conf, why: p.match.why, n: 0, cur: 0 }).get(k);
      r.n++; r.cur += p.current.length;
    }
    return [...m.values()].sort((a, b) => ['guess', 'likely', 'sure'].indexOf(a.conf) - ['guess', 'likely', 'sure'].indexOf(b.conf) || b.n - a.n);
  }, [g]);
  const howN = {}; for (const l of g.byProduct.values()) howN[l.how] = (howN[l.how] || 0) + 1;
  const confN = {}; for (const p of pairs) confN[p.conf] = (confN[p.conf] || 0) + 1;
  const cutoff = `${+db.meta.asOf.slice(0, 4) - 3}${db.meta.asOf.slice(4)}`;
  const miss = g.projects.filter((p) => p.status === 'done' && p.kind === 'epd' && !p.products.length).sort((a, b) => (b.target || '').localeCompare(a.target || ''));
  const recentMiss = miss.filter((p) => p.target && p.target >= cutoff);
  const asOfM = db.meta.asOf.slice(0, 7), after = recentMiss.filter((p) => p.target.slice(0, 7) > asOfM).length;
  return (
    <>
      <div className="row2">
        <Card eyebrow="어떻게 이었나" title="관리 엑셀 기업명 → 인증 목록 기업 → 인증 제품">
          <ol className="steps">
            <li><b>기업</b> 이름에서 (주)·괄호·'-논산' 같은 지역 표시와 '탄소중립센터'·'TP' 같은 지원사업 표시를 떼고, 영문 약칭은 한글로 읽어(PCE→피씨이) 견줍니다. 이름이 같거나 업종 말(레미콘·산업 등)만 다르면 이어 보고, 덜 비슷할수록 시군구와 제품군이 맞아야 합니다.</li>
            <li><b>제품</b> 이은 기업의 인증 제품 중 제품군·지역이 맞고, 인증 시작일이 프로젝트 취득월 -3~+4개월이면 그 프로젝트의 결과로 봅니다. 환경성적 뒤 저탄소로 바뀐 제품, 인증번호 연도가 취득 연도인 제품(그 뒤 갱신·변경)도 잇습니다.</li>
            <li><b>여럿이 맞으면</b> 같은 시기 → 영향범주 같음 → 호칭강도 일치 → 가까운 날짜 순으로 하나를 '수행 프로젝트'로 고릅니다.</li>
          </ol>
          <p className="note">틀린 연결은 scripts/build-gcm.mjs 맨 위 ALIAS(이름 짝 지정)·NOT(잇지 않을 짝)에 적고 <code>npm run gcm</code>을 다시 실행하면 고쳐집니다.</p>
        </Card>
        <Card eyebrow="연결 결과" title={<>유효 인증 <Em>{fmt(g.byProduct.size, 0)}종</Em> · 기업 짝 {pairs.length}개</>}>
          <div className="smini wide">
            <div><span>기업 짝 확신도</span>{['sure', 'likely', 'guess'].map((c) => <p key={c}>{CONF_LABEL[c]}<b>{confN[c] || 0}</b></p>)}</div>
            <div><span>제품을 이은 근거</span>{Object.entries(HOW_LABEL).map(([k, l]) => <p key={k} title={l}>{l.split('(')[0]}<b>{howN[k] || 0}</b></p>)}</div>
            <div><span>완료 프로젝트</span><p>유효 인증과 연결<b>{g.projects.filter((p) => p.status === 'done' && p.products.length).length}</b></p><p>기업만 연결(만료·전환)<b>{g.projects.filter((p) => p.status === 'done' && p.epdCompany && !p.products.length).length}</b></p><p>목록에 없음<b>{g.projects.filter((p) => p.status === 'done' && !p.epdCompany).length}</b></p></div>
          </div>
          <p className="note grow-end">확실 = 이름이 같거나 업종 말만 다르고 시군구도 같음. 유력 = 이름은 같지만 지역 정보가 시도까지만 있거나 핵심어만 같음. 추정 = 이름 일부만 같음(시군구·제품군 일치).</p>
        </Card>
      </div>
      <Card eyebrow="기업 짝" title="추정·유력부터 확인하세요" action={<div className="seg small"><button aria-pressed={!conf} onClick={() => setConf('')}>전체</button>{['guess', 'likely', 'sure'].map((c) => <button key={c} aria-pressed={conf === c} onClick={() => setConf(c)}>{CONF_LABEL[c]} {confN[c] || 0}</button>)}</div>}>
        <div className="table-wrap flat tall"><table className="dtable gtable">
          <thead><tr><th>관리 엑셀 기업명</th><th>인증 목록 기업명</th><th>확신도</th><th>근거</th><th className="num">프로젝트</th><th className="num">이은 유효 인증</th></tr></thead>
          <tbody>{pairs.filter((p) => !conf || p.conf === conf).map((p) => <tr key={p.k}><td><b>{p.company}</b></td><td>{p.epd}</td><td><span className={`pill c-${p.conf}`}>{CONF_LABEL[p.conf]}</span></td><td className="dim">{p.why.join(' · ')}</td><td className="num">{p.n}</td><td className="num">{p.cur || ''}</td></tr>)}</tbody>
        </table></div>
      </Card>
      <Card eyebrow="유효 인증과 잇지 못한 완료 프로젝트" title={<>{miss.length}건 · 최근 3년({ymd(cutoff)} 이후) 취득 {recentMiss.length}건 중 {after}건은 목록 기준일({ymd(db.meta.asOf)}) 뒤 취득, {recentMiss.length - after}건은 확인 필요</>} sub="3년보다 오래된 인증은 만료됐거나 저탄소로 전환되며 번호가 바뀌어 목록에 없는 것이 정상입니다. 최근 건은 비건설자재(포장 필름·패킹 등), 아직 목록 반영 전, 이름 차이일 수 있습니다.">
        <div className="table-wrap flat tall"><table className="dtable gtable">
          <thead><tr><th>취득월</th><th>기업명</th><th>지역</th><th>인증</th><th>제품군</th><th>인증 목록 기업</th></tr></thead>
          <tbody>{recentMiss.map((p) => <tr key={p.id} className={p.target.slice(0, 7) > asOfM ? '' : 'todo'}><td className="nowrap">{ymOf(p.target)}{p.target.slice(0, 7) > asOfM && <span className="pill" title="새 유효인증 목록을 받으면 이어집니다">목록 뒤</span>}</td><td><b>{p.company}</b></td><td>{p.areaText}</td><td className="nowrap">{typeText(p)} {p.subRaw}</td><td>{p.groupRaw}</td><td>{p.epdCompany || <span className="dim">찾지 못함</span>}</td></tr>)}</tbody>
        </table></div>
      </Card>
    </>
  );
}
