// 인증 현황: 개요 대시보드 + 세부 페이지.
// 색 원칙(사용자 요청 2026-11-29): 녹색 한 계열로 통일하고, 강조할 값만 짙은 녹색, 나머지는 옅은 회녹색.
// 호박색(강조)은 기준선·'최초' 같은 꼭 짚을 것 하나에만 쓴다. 카드는 한 줄에서 높이를 맞춘다.
import { useMemo, useState } from 'react';
import { asset, countBy, fmt, REGIONS, sig, ymd } from './lib.js';
import { ASSOC, CERT_TYPES, groupShares, MATERIALS, materialStats, quarterOf, quarters, remiconByRegion, timeline } from './dash.js';
import { Pin, Scope } from './parts.jsx';
import { CarbonSpread, DataNotes, Expiry, RegionPage, useTip } from './StatsView.jsx';
import { marketShare } from './gcm.js';
import { GcmStrip, YearBars } from './GcmView.jsx';

export const TABS = [['overview', '개요'], ['materials', '건설자재'], ['remicon', '레디믹스트 콘크리트'], ['raw', '레미콘 원료'], ['time', '시간 흐름'], ['region', '지역 지도'], ['data', '데이터 출처']];
/** 대시보드 색: 강조(main) 하나 + 회녹색 단계 + 기준선(accent) */
export const C = { main: '#1d7a5a', main2: '#4f9a77', soft: '#9fc7b2', mute: '#cfdcd5', mute2: '#e3ebe7', gray: '#8a9a92', ink: '#123b30', accent: '#e8962a' };
const GRAYS = ['#7f9189', '#9fb0a8', '#b9c6c0', '#cdd7d2', '#dde5e1', '#c4cec9', '#aebab4'];
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

export default function StatsView({ db, g, sub, go, onOpen, onList }) {
  const [validOnly, setValidOnly] = useState(true);
  const tab = TABS.some((t) => t[0] === sub) ? sub : 'overview';
  const products = useMemo(() => db.products.filter((p) => !validOnly || !p.expired), [db, validOnly]);
  const siteOf = (id) => db.siteMap.get(id);
  const d = useMemo(() => ({
    shares: groupShares(products, db.groups, db.families),
    regions: remiconByRegion(products, siteOf),
    mats: materialStats(products),
    tl: timeline(products, siteOf, 'remicon'),
    tlAll: timeline(products, siteOf),
  }), [products]);
  const share = useMemo(() => (g ? marketShare(g, db) : null), [g, db]);
  const open = (t) => go(`stats/${t}`);
  return (
    <main className="page stats-page dash">
      <section className="dhero">
        <div><h1>인증 현황</h1><p>환경성적표지 유효인증 목록({ymd(db.meta.asOf)} 기준)의 건설자재 {fmt(db.meta.funnel.construction, 0)}종을 자재·권역·원료·시간 흐름으로 정리했습니다.</p></div>
        <img src="/img/dashboard-hero.jpg" alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
      </section>
      <div className="tabrow">
        <nav className="subtabs" aria-label="인증 현황 세부 페이지">{TABS.map(([k, l]) => <a key={k} href={`#stats/${k}`} aria-current={tab === k ? 'page' : undefined}>{l}</a>)}</nav>
        <label className="check"><input type="checkbox" checked={validOnly} onChange={(e) => setValidOnly(e.target.checked)} />유효기간 지난 인증 빼기</label>
      </div>
      {tab === 'overview' && <Overview {...{ db, products, d, open, g, share }} />}
      {tab === 'materials' && <MaterialsPage {...{ db, products, d, onList }} />}
      {tab === 'remicon' && <RemiconPage {...{ db, products, d, onOpen, share }} />}
      {tab === 'raw' && <RawPage {...{ db, d, onList }} />}
      {tab === 'time' && <TimePage {...{ db, products, d, g }} />}
      {tab === 'region' && <RegionPage db={db} onOpen={onOpen} onList={onList} />}
      {tab === 'data' && <><DataNotes db={db} /><Sources /></>}
      {tab !== 'data' && <Sources short />}
    </main>
  );
}

/** 카드: 작은 분류 제목 + 한 줄 결론(헤드라인). 한 줄의 카드들은 높이를 맞춘다 */
export function Card({ eyebrow, title, sub, more, onMore, className = '', children, action, art }) {
  return (
    <section className={`card dcard ${className}`}>
      <div className="dhead">
        <div className="dtitle"><span className="eyebrow">{eyebrow}</span><h2>{title}</h2>{sub && <p className="dsub">{sub}</p>}</div>
        {action}{more && <button className="link more" onClick={onMore}>{more}</button>}
        {art && <img className="dart" src={art} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
      </div>
      {children}
    </section>
  );
}
export const Legend = ({ items }) => <div className="dlegend">{items.map(([l, c, dash]) => <span key={l}><i className={dash ? 'dash' : ''} style={{ background: dash ? 'none' : c, borderColor: c }} />{l}</span>)}</div>;
export const Em = ({ children }) => <b className="em">{children}</b>;

function Kpis({ products, regions }) {
  const sites = new Set(products.flatMap((p) => p.sites)).size;
  const low = products.filter((p) => p.scope === '저탄소제품').length;
  const cap = regions.find((r) => r.id === '경기도');
  const tiles = [
    [fmt(products.length, 0), '종', '인증 제품', '건설자재 · 유효기간 내'],
    [fmt(new Set(products.map((p) => p.company)).size, 0), '개사', '인증 기업', '해외 공장 기업 포함'],
    [fmt(sites, 0), '곳', '국내 생산 공장', `해외 공장 제품 ${products.filter((p) => p.foreign).length}종 별도`],
    [pct(low, products.length), '%', '저탄소제품 비율', `${fmt(low, 0)}종`],
    [pct(cap.plants, ASSOC.capital), '%', '수도권 레미콘 공장 인증률', `${cap.plants}곳 / 협회 집계 ${ASSOC.capital}곳`, true],
  ];
  return <div className="kpis2">{tiles.map(([v, u, l, s, hi]) => <div key={l} className={hi ? 'hi' : ''}><span>{l}</span><b>{v}<small>{u}</small></b><em>{s}</em></div>)}</div>;
}

/** 환경성적표지 전체 인증 중 건설자재 비중 (원자료 목록 기준, 유효기간 필터와 무관) */
function ShareStrip({ meta }) {
  const f = meta.funnel;
  const items = [['인증 제품', f.construction, f.total, '종'], ['저탄소제품', f.constructionLow, f.totalLow, '종'], ['인증 기업', f.constructionCompanies, f.companies, '개사']].filter(([, a, b]) => b);
  return (
    <section className="sharestrip">
      <div className="ss-head"><span className="eyebrow">환경성적표지 전체 인증 중 건설자재</span><h2>전체 인증 {fmt(f.total, 0)}종 중 <Em>{fmt(f.construction, 0)}종({fmt((f.construction / f.total) * 100, 1)}%)</Em>이 건설자재</h2><p className="dsub">{ymd(meta.asOf)} 기준 유효인증 목록 전체. 나머지는 식음료·생활용품(비내구재)·에너지·전자부품·화학원료 등입니다.</p></div>
      <div className="ss-meters">{items.map(([l, a, b, u]) => (
        <div key={l}><span>{l}</span><b>{fmt((a / b) * 100, 1)}<small>%</small></b><i><em style={{ width: `${(a / b) * 100}%` }} /></i><p>{fmt(a, 0)}{u} / 전체 {fmt(b, 0)}{u}</p></div>
      ))}</div>
    </section>
  );
}

function Overview({ db, products, d, open, g, share }) {
  const { shares, regions, mats, tl } = d;
  const top = shares.families[0];
  const cap = regions.find((r) => r.id === '경기도');
  const opc = mats.find((m) => m.id === 'opc'), fa = mats.find((m) => m.id === 'fa');
  const ext = tl.recentTotal - tl.recent['최초'];
  return (
    <>
      <ShareStrip meta={db.meta} />
      <Kpis products={products} regions={regions} />
      {g && share && <GcmStrip g={g} db={db} share={share} />}
      <div className="row2">
        <Card eyebrow="건설자재 · 자재별 인증" title={<><Em>{top.label}</Em>가 전체 인증의 {fmt(top.share * 100, 0)}%</>} more="자세히 →" onMore={() => open('materials')}>
          <FamilyDonut shares={shares} />
        </Card>
        <Card eyebrow="레디믹스트 콘크리트 · 권역별 인증 공장" title={<>수도권 레미콘 공장 <Em>{pct(cap.plants, ASSOC.capital)}%</Em>가 인증</>} more="자세히 →" onMore={() => open('remicon')}>
          <RegionBars regions={regions} />
          <Coverage regions={regions} />
        </Card>
      </div>
      <Card eyebrow="레디믹스트 콘크리트 주요 원료" art={asset('img/dash-raw.jpg')} title={<>시멘트·혼화재 인증 {fmt(mats.reduce((a, m) => a + m.products, 0), 0)}종 — 플라이애시는 포틀랜드시멘트보다 탄소 <Em>{opc.median && fa.median ? pct(opc.median - fa.median, opc.median) : 0}%</Em> 낮음</>} sub="위: 원료별 인증 현황 · 아래: 원료를 고르면 인증을 받은 시점을 시간선으로 보여줍니다" more="자세히 →" onMore={() => open('raw')}>
        <MaterialCards mats={mats} />
        <RawTimeline mats={mats} compact />
      </Card>
      <div className="row2">
        <Card eyebrow="시간 흐름 · 인증받은 레미콘 공장(누적)" art={asset('img/dash-time.jpg')} title={<>3년 새 <Em>{tl.cum[tl.qs[tl.qs.length - 1]].all}곳</Em> 인증 · 수도권은 협회 집계에 도달</>} more="자세히 →" onMore={() => open('time')}>
          <CumChart tl={tl} />
        </Card>
        <Card eyebrow={`최근 1년 레미콘 새 인증 ${fmt(tl.recentTotal, 0)}건`} title={<>새 인증의 <Em>{pct(ext, tl.recentTotal)}%</Em>는 기존 인증 기업의 확장</>} more="자세히 →" onMore={() => open('time')}>
          <Composition tl={tl} regions={regions} />
        </Card>
      </div>
    </>
  );
}

/** 도넛(SVG). 조각 사이 2px 틈, 마우스를 올리면 강조 */
export function Donut({ data, size = 190, thick = 30, center, onHover, active }) {
  const r = (size - thick) / 2, c = 2 * Math.PI * r, total = data.reduce((a, x) => a + x.value, 0) || 1;
  let off = 0;
  return (
    <svg className="donut2" viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={data.map((x) => `${x.label} ${x.value}`).join(', ')}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f3" strokeWidth={thick} />
      {data.map((x, i) => {
        const len = (x.value / total) * c, gap = data.length > 1 && len > 4 ? 2 : 0;
        const el = <circle key={x.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={x.color} strokeWidth={active === i ? thick + 6 : thick} strokeDasharray={`${Math.max(0.5, len - gap)} ${c - len + gap}`} strokeDashoffset={-off} transform={`rotate(-90 ${size / 2} ${size / 2})`} onMouseEnter={() => onHover?.(i)} onMouseLeave={() => onHover?.(null)} style={{ cursor: 'default', transition: 'stroke-width .12s' }}><title>{`${x.label} ${fmt(x.value, 0)}`}</title></circle>;
        off += len; return el;
      })}
      {center && <text x={size / 2} y={size / 2 - 4} textAnchor="middle" className="dc1">{center[0]}</text>}
      {center && <text x={size / 2} y={size / 2 + 16} textAnchor="middle" className="dc2">{center[1]}</text>}
    </svg>
  );
}

function FamilyDonut({ shares }) {
  const [hov, setHov] = useState(null);
  const data = shares.families.map((f, i) => ({ label: f.label, value: f.n, color: i === 0 ? C.main : GRAYS[(i - 1) % GRAYS.length], f }));
  const h = hov === null ? data[0] : data[hov];
  return (
    <div className="famdonut">
      <Donut data={data} active={hov} onHover={setHov} center={[`${fmt(h.f.share * 100, 1)}%`, h.label.length > 9 ? `${h.label.slice(0, 9)}…` : h.label]} />
      <table className="ltable">
        <tbody>{data.map((x, i) => (
          <tr key={x.label} className={`${i === 0 ? 'lead' : ''} ${hov === i ? 'on' : ''}`} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)}>
            <td><i style={{ background: x.color }} /></td><td><Pin family={x.f} size={15} /> {x.label}</td><td className="num">{fmt(x.value, 0)}종</td><td className="num pc">{fmt(x.f.share * 100, 1)}%</td>
          </tr>))}</tbody>
      </table>
    </div>
  );
}

function RegionBars({ regions }) {
  const tip = useTip();
  const rows = [...regions].sort((a, b) => b.plants - a.plants);
  const max = Math.max(1, ...rows.map((r) => r.plants));
  return (
    <div ref={tip.ref} onMouseLeave={tip.hide} className="rbars-wrap">
      <Legend items={[['저탄소제품 보유 공장', C.main], ['환경성적표지만', C.mute]]} />
      <ul className="rbars">{rows.map((r, i) => (
        <li key={r.id} className={i === 0 ? 'lead' : ''} onMouseMove={(e) => tip.move(e, <><b>{r.id} · {REGIONS.find((x) => x.id === r.id)?.hint}</b><span>인증 공장 {r.plants}곳 · 저탄소 보유 {r.lowPlants}곳</span><span>인증 제품 {fmt(r.products, 0)}종 · 저탄소 {fmt(r.low, 0)}종 · {r.companies}개사</span></>)}>
          <b className="rn">{r.id}</b>
          <div className="rtrack"><i className="lo" style={{ width: `${(r.lowPlants / max) * 100}%` }} /><i className="en" style={{ width: `${((r.plants - r.lowPlants) / max) * 100}%` }} /></div>
          <span className="rv"><b>{r.plants}</b>곳 · 저탄소 {pct(r.lowPlants, r.plants)}%</span>
        </li>))}</ul>
      {tip.el}
    </div>
  );
}

function Coverage({ regions }) {
  const cap = regions.find((r) => r.id === '경기도'), all = regions.reduce((a, r) => a + r.plants, 0);
  return (
    <div className="callout grow-end">
      <div className="cov2">
        <div><span>수도권</span><b>{cap.plants}<small>/{ASSOC.capital}곳</small></b><i><em style={{ width: `${Math.min(100, pct(cap.plants, ASSOC.capital))}%` }} /></i></div>
        <div><span>전국</span><b className="g">{all}<small>/{fmt(ASSOC.national, 0)}곳</small></b><i><em className="g" style={{ width: `${pct(all, ASSOC.national)}%` }} /></i></div>
      </div>
      <span>분모는 협회 집계 레미콘 공장 수(2025년 말). 수도권은 사실상 모두 인증을 받았고 전국은 {pct(all, ASSOC.national)}%입니다.</span>
    </div>
  );
}

function MaterialCards({ mats }) {
  const max = Math.max(1, ...mats.map((m) => m.median ?? 0));
  return (
    <div className="matcards">{mats.map((m) => (
      <div key={m.id} className="matcard">
        <div className="mtop"><em>{m.short}</em><b>{m.label}</b></div>
        <p><strong>{m.products}</strong>종 · {m.companies}개사{m.low ? ` · 저탄소 ${m.low}` : ''}</p>
        <div className="mbar" title={`톤당 탄소발자국 중앙값 ${sig(m.median)} kgCO₂e`}><i style={{ width: `${((m.median ?? 0) / max) * 100}%` }} /></div>
        <span>{m.median === null ? '탄소 값 없음' : <>톤당 <b>{sig(m.median)}</b> kgCO₂e <i>(중앙값)</i></>}</span>
      </div>))}</div>
  );
}

/**
 * 원료별 인증 취득 시간선: 원료마다 한 줄, 인증 시작일에 점. 원료를 고르면 그 줄을 강조하고 아래에 목록을 보여준다.
 * '꾸준히 받고 있다'를 보여주려고 분기마다 새 인증이 있었는지를 함께 적는다.
 */
export function RawTimeline({ mats, compact }) {
  const [sel, setSel] = useState('');
  const [hov, setHov] = useState(null);
  const all = mats.flatMap((m) => m.list.map((p) => ({ ...p, mat: m })));
  if (!all.length) return null;
  const starts = all.map((p) => p.start).sort();
  const qs = quarters(starts[0], starts[starts.length - 1]);
  const t0 = Date.parse(`${qs[0].slice(0, 4)}-${String((+qs[0][5] - 1) * 3 + 1).padStart(2, '0')}-01`);
  const lastQ = qs[qs.length - 1]; const t1 = Date.parse(`${+lastQ.slice(0, 4) + (lastQ[5] === '4' ? 1 : 0)}-${String(lastQ[5] === '4' ? 1 : +lastQ[5] * 3 + 1).padStart(2, '0')}-01`);
  const W = 1000, L = 150, R = 20, rowH = compact ? 30 : 38, top = 26, H = top + mats.length * rowH + 30;
  const X = (d) => L + ((Date.parse(d) - t0) / (t1 - t0)) * (W - L - R);
  const qx = (q) => X(`${q.slice(0, 4)}-${String((+q[5] - 1) * 3 + 1).padStart(2, '0')}-01`);
  const list = all.filter((p) => !sel || p.mat.id === sel).sort((a, b) => a.start.localeCompare(b.start));
  const perQ = countBy(list, (p) => quarterOf(p.start));
  const active = qs.filter((q) => perQ[q]).length;
  const firstNew = list.filter((p) => p.certType === '최초').length;
  const selM = mats.find((m) => m.id === sel);
  return (
    <div className="rawtl">
      <div className="rawbar">
        <div className="seg" role="group" aria-label="원료 고르기"><button aria-pressed={!sel} onClick={() => setSel('')}>전체 원료</button>{mats.map((m) => <button key={m.id} aria-pressed={sel === m.id} onClick={() => setSel(sel === m.id ? '' : m.id)}>{m.label}</button>)}</div>
        <p className="steady"><b>{qs.length}개 분기 중 {active}개 분기</b>에 {selM ? selM.label : '원료'} 새 인증 · 최초 인증 {firstNew}건 — 인증 취득이 끊기지 않고 이어지고 있습니다.</p>
      </div>
      <div className="tlwrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="원료별 인증 취득 시간선">
          {qs.map((q, i) => <g key={q}><rect x={qx(q)} y={top - 6} width={(W - L - R) / qs.length} height={H - top - 18} className={i % 2 ? 'band' : 'band2'} /><text x={qx(q) + (W - L - R) / qs.length / 2} y={H - 8} textAnchor="middle" className="ax">{q.slice(2)}</text>{perQ[q] ? <text x={qx(q) + (W - L - R) / qs.length / 2} y={14} textAnchor="middle" className="qn">+{perQ[q]}</text> : null}</g>)}
          {mats.map((m, i) => {
            const y = top + i * rowH + rowH / 2, on = !sel || sel === m.id;
            const ps = m.list.slice().sort((a, b) => a.start.localeCompare(b.start));
            return (
              <g key={m.id} className={on ? 'row on' : 'row off'} onClick={() => setSel(sel === m.id ? '' : m.id)} style={{ cursor: 'pointer' }}>
                <text x={L - 12} y={y + 4} textAnchor="end" className="rl">{m.label}</text>
                <line x1={L} x2={W - R} y1={y} y2={y} className="lane" />
                {ps.length > 1 && <line x1={X(ps[0].start)} x2={X(ps[ps.length - 1].start)} y1={y} y2={y} className="span" />}
                {ps.map((p) => <circle key={p.id} cx={X(p.start)} cy={y} r={hov === p.id ? 8 : p.certType === '최초' ? 6.5 : 5} className={`${p.certType === '최초' ? 'first' : 'ext'}`} onMouseEnter={() => setHov(p.id)} onMouseLeave={() => setHov(null)}><title>{`${ymd(p.start)} · ${p.company} · ${p.product} (${p.certType})`}</title></circle>)}
                <text x={W - R + 2} y={y + 4} className="rc">{ps.length}</text>
              </g>);
          })}
        </svg>
        <Legend items={[['최초 인증', C.main], ['갱신·파생·변경', C.soft], ['분기 위 숫자: 그 분기 새 인증 수', '#fff']].slice(0, 2)} />
      </div>
      {!compact || sel ? (
        <ol className="tllist">{list.map((p) => <li key={p.id} className={hov === p.id ? 'on' : ''} onMouseEnter={() => setHov(p.id)} onMouseLeave={() => setHov(null)}>
          <time>{ymd(p.start)}</time><i className={p.certType === '최초' ? 'first' : 'ext'} /><span><b>{p.company}</b> {p.product}</span><em>{p.certType}</em><span className="num">{sig(p.carbon.cmp)} <small>kgCO₂e/t</small></span>
        </li>)}</ol>
      ) : <p className="note">원료를 고르면 인증을 받은 순서대로 목록이 나옵니다. 점에 마우스를 올리면 기업과 제품이 보입니다.</p>}
    </div>
  );
}

/** 누적 인증 공장: 수도권(강조) · 전국(회색) 선 + 협회 수도권 공장 수 기준선 */
function CumChart({ tl, height = 250 }) {
  const [hover, setHover] = useState(null);
  const series = [['all', '전국', C.gray], ['경기도', '경기도(수도권)', C.main]];
  const W = 640, H = height, L = 40, B = 26, T = 14, R = 64;
  const vals = series.flatMap(([k]) => tl.qs.map((q) => tl.cum[q][k]));
  const ymax = Math.ceil(Math.max(ASSOC.capital, ...vals) / 100) * 100;
  const X = (i) => L + (i / Math.max(1, tl.qs.length - 1)) * (W - L - R), Y = (v) => T + (1 - v / ymax) * (H - T - B);
  const ticks = []; for (let v = 0; v <= ymax; v += 100) ticks.push(v);
  const last = tl.qs.length - 1;
  const area = (k) => `M${X(0)},${Y(0)} ${tl.qs.map((q, i) => `L${X(i)},${Y(tl.cum[q][k])}`).join(' ')} L${X(last)},${Y(0)} Z`;
  const onMove = (e) => { const r = e.currentTarget.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(last, Math.round(((x - L) / (W - L - R)) * last)))); };
  return (
    <div className="cum grow">
      <Legend items={[['경기도(수도권)', C.main], ['전국', C.gray], [`협회 집계 수도권 공장 ${ASSOC.capital}곳`, C.accent, true]]} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="분기별 누적 인증 레미콘 공장 수" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => <g key={v}><line className="grid" x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} /><text className="ax" x={L - 6} y={Y(v) + 3} textAnchor="end">{v}</text></g>)}
        {tl.qs.map((q, i) => (i % 2 === 0 || i === last) && <text key={q} className="ax" x={X(i)} y={H - 8} textAnchor="middle">{q.slice(2)}</text>)}
        <path d={area('경기도')} className="areaM" />
        <line className="ref" x1={L} x2={W - R} y1={Y(ASSOC.capital)} y2={Y(ASSOC.capital)} />
        {series.map(([k, , c]) => <polyline key={k} points={tl.qs.map((q, i) => `${X(i)},${Y(tl.cum[q][k])}`).join(' ')} style={{ stroke: c, strokeWidth: k === '경기도' ? 3.5 : 2 }} />)}
        {series.map(([k, , c]) => <g key={k}><circle cx={X(last)} cy={Y(tl.cum[tl.qs[last]][k])} r="5" style={{ fill: c }} /><text className={`endt ${k === '경기도' ? 'm' : ''}`} x={X(last) + 9} y={Y(tl.cum[tl.qs[last]][k]) + 4}>{tl.cum[tl.qs[last]][k]}곳</text></g>)}
        {hover !== null && <g><line className="cross" x1={X(hover)} x2={X(hover)} y1={T} y2={H - B} />{series.map(([k, , c]) => <circle key={k} cx={X(hover)} cy={Y(tl.cum[tl.qs[hover]][k])} r="4" style={{ fill: '#fff', stroke: c, strokeWidth: 2 }} />)}</g>}
      </svg>
      {hover !== null && <div className="cumtip" style={{ left: `${(X(hover) / W) * 100}%` }}><b>{tl.qs[hover]}</b>{series.slice().reverse().map(([k, l, c]) => <span key={k}><i style={{ background: c }} />{l} {tl.cum[tl.qs[hover]][k]}곳 <em>(+{tl.newPlants[tl.qs[hover]][k]})</em></span>)}</div>}
      <p className="note">현재 유효한 인증의 시작일 기준. 공장마다 가장 이른 시작일을 그 공장이 인증받은 시점으로 셉니다.</p>
    </div>
  );
}

function Composition({ tl, regions }) {
  const [hov, setHov] = useState(null);
  const total = tl.recentTotal || 1;
  const ext = total - tl.recent['최초'];
  const data = [
    { label: '파생(같은 기업의 다른 규격)', value: tl.recent['파생'], color: C.main },
    { label: '변경·갱신·동일', value: tl.recent['변경'] + tl.recent['갱신'] + tl.recent['동일'], color: C.soft },
    { label: '최초(새로 인증받은 기업)', value: tl.recent['최초'], color: C.accent },
  ].filter((x) => x.value);
  const cap = tl.qs.slice(-2).map((q) => tl.cum[q]['경기도']);
  return (
    <div className="compo grow">
      <div className="famdonut">
        <Donut data={data} active={hov} onHover={setHov} center={[`${pct(hov === null ? ext : data[hov].value, total)}%`, hov === null ? '기존 기업 확장' : data[hov].label.split('(')[0]]} />
        <table className="ltable"><tbody>{data.map((x, i) => <tr key={x.label} className={hov === i ? 'on' : ''} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)}><td><i style={{ background: x.color }} /></td><td>{x.label}</td><td className="num">{fmt(x.value, 0)}건</td><td className="num pc">{pct(x.value, total)}%</td></tr>)}</tbody></table>
      </div>
      <div className="callout grow-end"><b>신규 진입보다 기존 인증의 확장이 대부분입니다</b><span>수도권 인증 공장은 직전 분기 {cap[0]}곳 → 이번 분기 {cap[1]}곳으로 협회 집계({ASSOC.capital}곳)에 닿았습니다. 저탄소 공장 {regions.reduce((a, r) => a + r.lowPlants, 0)}곳 / 인증 공장 {regions.reduce((a, r) => a + r.plants, 0)}곳. 기간: {tl.qs.slice(-4)[0]}~{tl.qs[tl.qs.length - 1]}.</span></div>
    </div>
  );
}

// ───────── 세부 페이지 ─────────

function MaterialsPage({ db, products, d, onList }) {
  const [group, setGroup] = useState('remicon');
  const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
  const groups = d.shares.families.flatMap((f) => f.groups.map((g) => ({ ...g, fam: f }))).sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...groups.map((g) => g.n));
  return (
    <>
      <div className="row2">
        <Card eyebrow="제품군 분류" title={<>{d.shares.families.length}개 분류 · 건설자재 {fmt(d.shares.total, 0)}종</>}><FamilyDonut shares={d.shares} /></Card>
        <Card eyebrow="제품군 상세 상위 10" title={<>레미콘 다음은 <Em>{groups[1]?.label}</Em> {fmt(groups[1]?.n ?? 0, 0)}종</>}>
          <ul className="hbars">{groups.slice(0, 10).map((g, i) => <li key={g.id} className={i === 0 ? 'lead' : ''}><span><Pin family={g.fam} size={14} /> {g.label}</span><div><i style={{ width: `${(g.n / max) * 100}%` }} /></div><b>{fmt(g.n, 0)}종 · {fmt(g.share * 100, 1)}%</b></li>)}</ul>
        </Card>
      </div>
      <Card eyebrow="제품군 상세 표" title="행을 누르면 아래 탄소 분포가 바뀝니다">
        <div className="table-wrap flat"><table className="dtable">
          <thead><tr><th>제품군 분류</th><th>제품군 상세</th><th className="num">인증 제품</th><th className="num">비율</th><th className="num">저탄소</th><th className="num">기업</th><th className="num">공장</th><th className="num">탄소발자국 중앙값</th><th></th></tr></thead>
          <tbody>{d.shares.families.flatMap((f) => f.groups.map((g, i) => {
            const ps = products.filter((p) => p.group === g.id);
            const uc = countBy(ps.filter((p) => p.carbon.cmp !== null), (p) => p.carbon.unit); const unit = Object.keys(uc).sort((a, b) => uc[b] - uc[a])[0];
            const m = median(ps.filter((p) => p.carbon.unit === unit && p.carbon.cmp !== null).map((p) => p.carbon.cmp));
            return (
              <tr key={g.id} className={group === g.id ? 'on' : ''} onClick={() => setGroup(g.id)}>
                <td className="nowrap">{i === 0 && <><Pin family={db.family[f.id]} size={14} /> {f.label}</>}</td>
                <td><b>{g.label}</b></td><td className="num">{fmt(g.n, 0)}</td><td className="num">{fmt(g.share * 100, 1)}%</td>
                <td className="num">{fmt(g.low, 0)} <span className="dim">({pct(g.low, g.n)}%)</span></td>
                <td className="num">{new Set(ps.map((p) => p.company)).size}</td><td className="num">{new Set(ps.flatMap((p) => p.sites)).size}</td>
                <td className="num">{m === null ? '–' : `${sig(m)} kgCO₂e/${unit === 'm³' ? '㎥' : unit === 'm²' ? '㎡' : unit === 'ton' ? 't' : unit}`}</td>
                <td><button className="link" onClick={(e) => { e.stopPropagation(); onList({ groups: [g.id] }); }}>목록</button></td>
              </tr>);
          }))}</tbody>
        </table></div>
      </Card>
      <Card eyebrow="탄소발자국 분포" title={db.group[group]?.label}><CarbonSpread key={group} products={products.filter((p) => p.group === group)} group={group} db={db} /></Card>
    </>
  );
}

function RemiconPage({ db, products, d, onOpen, share }) {
  const mineOf = (id) => share?.regions.find((r) => r.id === id);
  const [reg, setReg] = useState('');
  const rm = products.filter((p) => p.group === 'remicon');
  const inReg = (p) => !reg || p.regions.includes(reg);
  const all = d.regions.reduce((a, r) => ({ plants: a.plants + r.plants, lowPlants: a.lowPlants + r.lowPlants, products: a.products + r.products, low: a.low + r.low }), { plants: 0, lowPlants: 0, products: 0, low: 0 });
  const strengths = [...new Set(rm.map((p) => p.spec?.strength).filter(Boolean))].sort((a, b) => a - b);
  const sRows = strengths.map((s) => { const ps = rm.filter((p) => p.spec?.strength === s && inReg(p)); return { s, n: ps.length, low: ps.filter((p) => p.scope === '저탄소제품').length }; }).filter((r) => r.n);
  const maxN = Math.max(1, ...sRows.map((r) => r.n));
  const topS = [...sRows].sort((a, b) => b.n - a.n)[0];
  return (
    <>
      <div className="row2">
        <Card eyebrow="권역별 인증 공장과 저탄소제품" title={<>인증 공장 {all.plants}곳 중 <Em>{pct(all.lowPlants, all.plants)}%</Em>가 저탄소제품 보유</>}><RegionBars regions={d.regions} /><Coverage regions={d.regions} /></Card>
        <Card eyebrow="권역별 표" title="행을 누르면 아래 그래프가 그 권역으로 바뀝니다">
          <div className="table-wrap flat grow"><table className="dtable">
            <thead><tr><th>권역</th><th className="num">인증 공장</th>{share && <th className="num" title="그리너스 관리 자료와 연결된 인증 제품이 있는 공장(유효 인증 기준)">그리너스 수행</th>}<th className="num">저탄소 보유</th><th className="num">인증 제품</th><th className="num">저탄소 제품</th><th className="num">기업</th><th className="num">24MPa 중앙값</th></tr></thead>
            <tbody>{d.regions.map((r) => <tr key={r.id} className={reg === r.id ? 'on' : ''} onClick={() => setReg(reg === r.id ? '' : r.id)}><td className="nowrap" title={REGIONS.find((x) => x.id === r.id)?.hint}><b>{r.id}</b></td><td className="num">{r.plants}</td>{share && <td className="num gcmcol">{mineOf(r.id)?.mine ?? 0} <span className="dim">({pct(mineOf(r.id)?.mine ?? 0, mineOf(r.id)?.plants ?? 0)}%)</span></td>}<td className="num">{r.lowPlants} <span className="dim">({pct(r.lowPlants, r.plants)}%)</span></td><td className="num">{fmt(r.products, 0)}</td><td className="num">{fmt(r.low, 0)} <span className="dim">({pct(r.low, r.products)}%)</span></td><td className="num">{r.companies}</td><td className="num">{r.median24 === null ? '–' : `${sig(r.median24)} kg/㎥`}</td></tr>)}
              <tr className="sum"><td>합계</td><td className="num">{all.plants}</td>{share && <td className="num gcmcol">{share.regions.reduce((a, r) => a + r.mine, 0)} <span className="dim">({pct(share.regions.reduce((a, r) => a + r.mine, 0), share.regions.reduce((a, r) => a + r.plants, 0))}%)</span></td>}<td className="num">{all.lowPlants} ({pct(all.lowPlants, all.plants)}%)</td><td className="num">{fmt(all.products, 0)}</td><td className="num">{fmt(all.low, 0)} ({pct(all.low, all.products)}%)</td><td className="num">–</td><td className="num"></td></tr>
            </tbody>
          </table></div>
          <p className="note">권역은 공장 위치로 정했습니다. 여러 권역에 공장이 있는 인증은 권역마다 셉니다. <button className="link" onClick={() => onOpen({ groups: ['remicon'], regions: reg ? [reg] : [] })}>지도에서 보기</button></p>
        </Card>
      </div>
      <div className="row2">
        <Card eyebrow={`호칭강도별 인증 제품${reg ? ` · ${reg}` : ''}`} title={<>가장 많은 강도는 <Em>{topS?.s} MPa</Em> ({topS?.n}종)</>}>
          <Legend items={[['저탄소제품', C.main], ['환경성적표지만', C.mute]]} />
          <ul className="sbars">{sRows.map((r) => <li key={r.s} className={r === topS ? 'lead' : ''} title={`${r.s} MPa: ${r.n}종 중 저탄소 ${r.low}종`}><span>{r.s} MPa</span><div><i className="lo" style={{ width: `${(r.low / maxN) * 100}%` }} /><i className="en" style={{ width: `${((r.n - r.low) / maxN) * 100}%` }} /></div><b>{r.n}종 · {pct(r.low, r.n)}%</b></li>)}</ul>
        </Card>
        <Card eyebrow={`호칭강도별 탄소발자국${reg ? ` · ${reg}` : ''}`} title="강도가 높을수록 탄소발자국이 커집니다"><CarbonSpread key={reg} products={rm.filter(inReg)} group="remicon" db={db} /></Card>
      </div>
    </>
  );
}

function RawPage({ db, d, onList }) {
  const opc = d.mats.find((m) => m.id === 'opc'), fa = d.mats.find((m) => m.id === 'fa'), slag = d.mats.find((m) => m.id === 'slag');
  return (
    <>
      <Card eyebrow="레디믹스트 콘크리트 주요 원료 5종" art={asset('img/dash-raw.jpg')} title={<>고로슬래그시멘트는 포틀랜드시멘트보다 톤당 탄소 <Em>{pct(opc.median - slag.median, opc.median)}%</Em>, 플라이애시는 <Em>{pct(opc.median - fa.median, opc.median)}%</Em> 낮습니다</>}>
        <MaterialCards mats={d.mats} />
      </Card>
      <Card eyebrow="원료별 인증 취득 시간선" art={asset('img/dash-time.jpg')} title="원료를 고르면 그 원료의 인증 취득 순서가 나옵니다">
        <RawTimeline mats={d.mats} />
      </Card>
      <p className="note">기초시멘트(포틀랜드·고로슬래그·기타 혼합시멘트·고로슬래그미분말·플라이애시)는 제품군 분류 '기초시멘트'와 같습니다. 고화재·탈황석고는 '모르타르·골재·부원료'로 따로 뒀습니다. 포장 제품(40kg 등)은 1톤 기준으로 환산했습니다. <button className="link" onClick={() => onList({ families: ['cement'] })}>제품 목록에서 보기</button></p>
    </>
  );
}

function TimePage({ db, products, d, g }) {
  const [scope, setScope] = useState('remicon');
  const tl = scope === 'remicon' ? d.tl : d.tlAll;
  const tip = useTip();
  const max = Math.max(1, ...tl.qs.map((q) => CERT_TYPES.reduce((a, t) => a + tl.byType[q][t], 0)));
  const TYPE = { 최초: C.accent, 파생: C.main, 변경: C.soft, 갱신: C.gray, 동일: C.mute };
  return (
    <>
      <div className="row2">
        <Card eyebrow="인증받은 레미콘 공장(누적)" art={asset('img/dash-time.jpg')} title={<>3년 새 <Em>{d.tl.cum[d.tl.qs[d.tl.qs.length - 1]].all}곳</Em> · 수도권은 협회 집계에 도달</>}><CumChart tl={d.tl} /></Card>
        <Card eyebrow={`최근 1년 새 인증 ${fmt(d.tl.recentTotal, 0)}건`} title={<>새 인증의 <Em>{pct(d.tl.recentTotal - d.tl.recent['최초'], d.tl.recentTotal)}%</Em>는 기존 인증 기업의 확장</>}><Composition tl={d.tl} regions={d.regions} /></Card>
      </div>
      <Card eyebrow="권역별 누적 인증 공장" title="수도권은 기준선에 닿았고, 다른 권역은 계속 늘고 있습니다">
        <div className="spark6">{REGIONS.map((r) => {
          const vals = d.tl.qs.map((q) => d.tl.cum[q][r.id]); const mx = Math.max(1, ...vals, r.id === '경기도' ? ASSOC.capital : 0);
          const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * 200},${60 - (v / mx) * 56}`).join(' ');
          return <div key={r.id} className={r.id === '경기도' ? 'hi' : ''}><b>{r.id}</b><span>{vals[vals.length - 1]}곳</span><svg viewBox="0 0 200 62" role="img" aria-label={`${r.id} 누적 인증 공장`}>{r.id === '경기도' && <line className="ref" x1="0" x2="200" y1={60 - (ASSOC.capital / mx) * 56} y2={60 - (ASSOC.capital / mx) * 56} />}<polyline points={pts} /></svg><em>{r.hint}</em></div>;
        })}</div>
      </Card>
      <Card eyebrow="분기별 새 인증(인증구분별)" title="매 분기 새 인증이 이어지고 있습니다" action={<div className="seg small"><button aria-pressed={scope === 'remicon'} onClick={() => setScope('remicon')}>레디믹스트 콘크리트</button><button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>건설자재 전체</button></div>}>
        <Legend items={CERT_TYPES.filter((t) => tl.qs.some((q) => tl.byType[q][t])).map((t) => [t, TYPE[t]])} />
        <div className="qbars" ref={tip.ref} onMouseLeave={tip.hide}>{tl.qs.map((q) => {
          const tot = CERT_TYPES.reduce((a, t) => a + tl.byType[q][t], 0), lo = tl.low[q];
          return <div key={q} onMouseMove={(e) => tip.move(e, <><b>{q} · {tot}건</b>{CERT_TYPES.filter((t) => tl.byType[q][t]).map((t) => <span key={t}>{t} {tl.byType[q][t]}건</span>)}<span>저탄소 비율 {pct(lo[0], lo[1])}%</span></>)}>
            <b>{tot}</b><div className="stack" style={{ height: `${(tot / max) * 100}%` }}>{CERT_TYPES.map((t) => tl.byType[q][t] > 0 && <i key={t} style={{ flexGrow: tl.byType[q][t], background: TYPE[t] }} />)}</div><span>{q.slice(2)}</span>
          </div>;
        })}{tip.el}</div>
        <p className="note">현재 유효한 인증만 있는 목록이라, 오래전에 받은 인증은 마지막 갱신·변경 시점에 잡힙니다.</p>
      </Card>
      {g && <Card eyebrow="그리너스 인증 취득 이력 · 과거 인증 포함" title={<>유효인증 목록에 없는 만료·전환 인증까지 — 2020년부터 <Em>{fmt(g.projects.filter((p) => p.status === 'done').length, 0)}건</Em> 완료</>} sub="그리너스 관리 엑셀의 완료 프로젝트를 취득월 기준으로 셉니다. 유효인증 목록은 지금 유효한 인증만 담고 있어 오래된 인증은 마지막 갱신 시점에만 보입니다." more="컨설팅 실적 →" onMore={() => { location.hash = 'gcm'; }}>
        <YearBars g={g} />
      </Card>}
      <Card eyebrow="유효기간 만료 예정" title="앞으로 12개월 동안 만료되는 인증"><Expiry products={products} /></Card>
    </>
  );
}

function Sources({ short }) {
  return (
    <p className="sources">출처: 환경성적표지 유효인증 제품목록(한국환경산업기술원) · 전국·수도권 레미콘 공장 수: {ASSOC.source}({ASSOC.via}{short ? '' : <>, <a href={ASSOC.url} target="_blank" rel="noreferrer">기사</a></>}). 협회 원자료가 아닌 보도 인용 수치이며 공장 수 집계 기준(가동 여부 등)이 인증 목록의 공장 주소와 다를 수 있습니다. 삽화: Canva AI.</p>
  );
}

export { MATERIALS };
