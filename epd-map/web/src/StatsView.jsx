import { useEffect, useMemo, useRef, useState } from 'react';
import { asset, countBy, fmt, median, PRECISION, SCOPES, sig, unitText, ymd } from './lib.js';
import { specKey } from './decide.js';
import { Pin } from './parts.jsx';

// 순차 색(한 색상, 밝음 → 진함). 0은 회색으로 따로 둔다.
export const RAMP = ['#dcefe3', '#a9d6ba', '#6fb991', '#36936a', '#16654a'];
const ZERO = '#eef1ef';
const METRICS = [['products', '제품 수'], ['sites', '공장 수'], ['companies', '기업 수']];
const geoCache = {};
// 경계 자료(KOSTAT 2018) 이후 바뀐 이름 → 경계 자료의 이름
const SGG_ALIAS = { '인천 미추홀구': '인천 남구', '인천 검단구': '인천 서구', '인천 서해구': '인천 서구', '인천 제물포구': '인천 중구', '인천 영종구': '인천 중구', '경기 여주군': '경기 여주시', '충남 당진군': '충남 당진시' };
const loadGeo = (k) => (geoCache[k] ??= fetch(asset(`geo/${k}.json`)).then((r) => r.json()));

/** 위경도 → SVG 좌표 (위도 36° 기준 등장방형). 먼 섬(울릉·독도 등)은 그대로 둔다 */
function project(features, W) {
  const x0 = 124.6, x1 = 131.0, y0 = 38.65, y1 = 33.05, k = Math.cos((36 * Math.PI) / 180);
  const s = W / ((x1 - x0) * k), H = (y0 - y1) * s;
  const P = ([lng, lat]) => `${((lng - x0) * k * s).toFixed(1)},${((y0 - lat) * s).toFixed(1)}`;
  const paths = features.map((f) => {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const d = polys.map((poly) => poly.map((ring) => `M${ring.filter((_, i) => i % 2 === 0 || ring.length < 40).map(P).join('L')}Z`).join('')).join('');
    return { props: f.properties, d };
  });
  return { paths, H };
}
const classOf = (v, max) => (!v ? -1 : Math.min(RAMP.length - 1, Math.floor((Math.sqrt(v) / Math.sqrt(max)) * RAMP.length - 1e-9)));

/** 세부 페이지 '지역 지도': 시도·시군구 지도, 제품군별 막대, 제품군 × 시도 표, 탄소 분포 */
export function RegionPage({ db, onOpen, onList }) {
  const [group, setGroup] = useState('');
  const [scope, setScope] = useState('');
  const [metric, setMetric] = useState('products');
  const [level, setLevel] = useState('sido');
  const [region, setRegion] = useState('');
  const [validOnly, setValidOnly] = useState(true);
  const { meta } = db;

  // 전체 기준(제품군 선택 전): 상단 수치와 제품군 × 지역 표에 쓴다
  const base = useMemo(() => db.products.filter((p) => (!scope || p.scope === scope) && (!validOnly || !p.expired)), [db, scope, validOnly]);
  const sel = useMemo(() => base.filter((p) => !group || p.group === group), [base, group]);
  const keyOfSite = (s) => { if (level === 'sido') return s.sido; const k = `${s.sido} ${s.sigungu.split(' ')[0]}`; return SGG_ALIAS[k] || k; };
  const inRegion = (p) => !region || p.siteList.some((s) => keyOfSite(s) === region);
  const selR = useMemo(() => sel.filter(inRegion), [sel, region, level]);

  // 지역별 지표
  const byRegion = useMemo(() => {
    const m = {};
    for (const p of sel) for (const s of p.siteList) {
      const k = keyOfSite(s);
      const r = (m[k] ??= { products: new Set(), sites: new Set(), companies: new Set() });
      r.products.add(p.id); r.sites.add(s.id); r.companies.add(p.company);
    }
    return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { products: v.products.size, sites: v.sites.size, companies: v.companies.size }]));
  }, [sel, level]);

  const kpi = useMemo(() => {
    const sitesSet = new Set(selR.flatMap((p) => p.sites));
    const low = selR.filter((p) => p.scope === '저탄소제품').length;
    return { products: selR.length, companies: new Set(selR.map((p) => p.company)).size, sites: sitesSet.size, low, soon: selR.filter((p) => p.soon).length, foreign: selR.filter((p) => p.foreign).length };
  }, [selR]);

  const groupCounts = useMemo(() => countBy(base.filter(inRegion), (p) => p.group), [base, region, level]);
  const g = group && db.group[group];

  return (
    <>
      <div className="filterbar" role="group" aria-label="현황 조건">
        <label className="sel"><span>제품군 상세</span><select className="field" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">전체 건설자재</option>{db.families.map((fam) => <optgroup key={fam.id} label={fam.label}>{db.groups.filter((x) => x.family === fam.id).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>)}</select></label>
        <div className="seg" role="group" aria-label="영향범주"><button aria-pressed={!scope} onClick={() => setScope('')}>전체</button>{SCOPES.map((s) => <button key={s.id} aria-pressed={scope === s.id} onClick={() => setScope(s.id)}>{s.label}</button>)}</div>
        <label className="check"><input type="checkbox" checked={validOnly} onChange={(e) => setValidOnly(e.target.checked)} />유효기간 지난 인증 빼기</label>
        {region && <button className="chip" aria-pressed="true" onClick={() => setRegion('')}>{region} ×</button>}
      </div>

      <p className="note">지도의 지역을 누르면 오른쪽 막대와 아래 탄소 분포가 그 지역으로 바뀝니다.{region ? ` 선택: ${region} · 제품 ${fmt(kpi.products, 0)}종 · 공장 ${fmt(kpi.sites, 0)}곳` : ''}</p>

      <div className="two map-two">
        <section className="card">
          <div className="chead"><h2>지역별 {METRICS.find((m) => m[0] === metric)[1]}</h2>
            <div className="seg small" role="group" aria-label="지표">{METRICS.map(([k, l]) => <button key={k} aria-pressed={metric === k} onClick={() => setMetric(k)}>{l}</button>)}</div>
            <div className="seg small" role="group" aria-label="지도 단위">{[['sido', '시도'], ['sigungu', '시군구']].map(([k, l]) => <button key={k} aria-pressed={level === k} onClick={() => { setLevel(k); setRegion(''); }}>{l}</button>)}</div>
          </div>
          <Choropleth level={level} data={byRegion} metric={metric} region={region} setRegion={setRegion} />
          <RegionTable db={db} data={byRegion} metric={metric} level={level} region={region} setRegion={setRegion} />
        </section>
        <section className="card">
          <div className="chead"><h2>{region || '전국'} · 제품군별 인증 제품</h2><button className="link" onClick={() => onOpen({ sido: level === 'sido' && region ? [region] : [], groups: group ? [group] : [], scopes: scope ? [scope] : [], validOnly })}>지도에서 보기</button></div>
          <GroupBars db={db} counts={groupCounts} group={group} setGroup={setGroup} />
        </section>
      </div>

      <section className="card">
        <div className="chead"><h2>제품군 × 시도 인증 제품 수</h2><span className="note">칸을 누르면 그 지역의 제품 목록을 엽니다</span></div>
        <Matrix db={db} products={base} onCell={(gid, sido) => onList({ groups: [gid], sido: sido ? [sido] : [], scopes: scope ? [scope] : [], validOnly })} />
      </section>

      <section className="card">
        <div className="chead"><h2>탄소발자국 분포{g ? ` · ${g.label}` : ''}{region ? ` · ${region}` : ''}</h2></div>
        {g ? <CarbonSpread products={selR} group={group} db={db} /> : <p className="note">위에서 제품군 상세를 고르면 규격(강도 등)별 탄소발자국 범위와 중앙값을 보여줍니다.</p>}
        {!g && <div className="quick">{['remicon', 'ascon', 'pc_arch', 'phc', 'rebar', 'insulation'].filter((x) => db.group[x]).map((x) => <button key={x} className="chip" onClick={() => setGroup(x)}><Pin family={db.family[db.group[x].family]} size={12} />{db.group[x].label}</button>)}</div>}
      </section>
    </>
  );
}

/** 툴팁: 카드 안에서 마우스를 따라다닌다 */
export function useTip() {
  const [tip, setTip] = useState(null);
  const ref = useRef(null);
  const move = (e, html) => { const r = ref.current.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, html }); };
  const el = tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.html}</div>;
  return { ref, move, hide: () => setTip(null), el };
}

function Choropleth({ level, data, metric, region, setRegion }) {
  const [geo, setGeo] = useState(null);
  const tip = useTip();
  useEffect(() => { let live = true; Promise.all([loadGeo('sido'), level === 'sigungu' ? loadGeo('sigungu') : null]).then(([a, b]) => live && setGeo({ sido: a, sigungu: b })); return () => { live = false; }; }, [level]);
  const W = 420;
  const shapes = useMemo(() => geo && { sido: project(geo.sido.features, W), sigungu: geo.sigungu && project(geo.sigungu.features, W) }, [geo]);
  if (!shapes) return <div className="mapph">경계를 불러오는 중</div>;
  const layer = level === 'sigungu' && shapes.sigungu ? shapes.sigungu : shapes.sido;
  const keyOf = (p) => (level === 'sido' ? p.sido : `${p.sido} ${p.name.replace(/(시)[^시]+구$/, '$1')}`);
  const vals = Object.values(data).map((v) => v[metric]);
  const max = Math.max(1, ...vals);
  const steps = RAMP.map((_, i) => Math.round(((i + 1) / RAMP.length) ** 2 * max));
  return (
    <div className="choro" ref={tip.ref} onMouseLeave={tip.hide}>
      <svg viewBox={`0 0 ${W} ${layer.H.toFixed(0)}`} role="img" aria-label="지역별 인증 현황 지도">
        {layer.paths.map(({ props, d }, i) => {
          const k = keyOf(props), v = data[k]?.[metric] || 0, c = classOf(v, max);
          const on = region === k;
          return <path key={i} d={d} fill={c < 0 ? ZERO : RAMP[c]} className={on ? 'on' : ''} onClick={() => setRegion(region === k ? '' : k)}
            onMouseMove={(e) => tip.move(e, <><b>{k}</b><span>제품 {fmt(data[k]?.products || 0, 0)} · 공장 {fmt(data[k]?.sites || 0, 0)} · 기업 {fmt(data[k]?.companies || 0, 0)}</span></>)} />;
        })}
        {level === 'sigungu' && shapes.sido.paths.map(({ d }, i) => <path key={`s${i}`} d={d} className="outline" />)}
      </svg>
      {level === 'sigungu' && <p className="note">행정경계는 통계청 2018년 자료입니다. 그 뒤 생긴 구(인천 검단구·제물포구 등)는 옛 구에 합쳐 셉니다. 구가 있는 시는 시 단위로 묶었습니다.</p>}
      <div className="ramp" aria-hidden="true"><span>0</span><i style={{ background: ZERO }} />{RAMP.map((c, i) => <i key={c} style={{ background: c }} title={`~${steps[i]}`} />)}<span>{fmt(max, 0)}</span></div>
      {tip.el}
    </div>
  );
}

export function GroupBars({ db, counts, group, setGroup }) {
  const [all, setAll] = useState(false);
  const sorted = db.groups.filter((x) => counts[x.id]).sort((a, b) => counts[b.id] - counts[a.id]);
  const rows = all ? sorted : sorted.filter((x, i) => i < 12 || x.id === group);
  const max = Math.max(1, ...rows.map((x) => counts[x.id]));
  if (!rows.length) return <p className="none">해당 지역에 인증 제품이 없습니다.</p>;
  return (
    <ul className="gbars">{rows.map((x) => (
      <li key={x.id} className={group === x.id ? 'on' : ''}><button onClick={() => setGroup(group === x.id ? '' : x.id)} title={`${x.label} ${counts[x.id]}종`}>
        <span><Pin family={db.family[x.family]} size={11} />{x.label}</span><b>{fmt(counts[x.id], 0)}</b><i style={{ width: `${(counts[x.id] / max) * 100}%`, background: db.family[x.family].color }} />
      </button></li>))}
      {sorted.length > rows.length && <li><button className="link more-g" onClick={() => setAll(true)}>나머지 {sorted.length - rows.length}개 제품군 보기</button></li>}
      {all && sorted.length > 12 && <li><button className="link more-g" onClick={() => setAll(false)}>상위 12개만 보기</button></li>}
    </ul>
  );
}

function RegionTable({ db, data, metric, level, region, setRegion }) {
  const rows = Object.entries(data).filter(([k]) => k && !/^\s*$/.test(k)).sort((a, b) => b[1][metric] - a[1][metric]);
  const list = level === 'sido' ? rows : rows.slice(0, 15);
  return (
    <details className="rtable">
      <summary>{level === 'sido' ? '시도별 표' : '시군구 상위 15곳'}</summary>
      <table><thead><tr><th>지역</th><th className="num">제품</th><th className="num">공장</th><th className="num">기업</th></tr></thead>
        <tbody>{list.map(([k, v]) => <tr key={k} className={region === k ? 'on' : ''}><td><button className="link" onClick={() => setRegion(region === k ? '' : k)}>{k}</button></td><td className="num">{fmt(v.products, 0)}</td><td className="num">{fmt(v.sites, 0)}</td><td className="num">{fmt(v.companies, 0)}</td></tr>)}</tbody></table>
    </details>
  );
}

function Matrix({ db, products, onCell }) {
  const cols = [...db.sido, '해외'];
  const cell = useMemo(() => {
    const m = {};
    for (const p of products) for (const s of p.sido) { const k = `${p.group}|${s}`; m[k] = (m[k] || 0) + 1; }
    return m;
  }, [products]);
  const gTotal = countBy(products, (p) => p.group), sTotal = countBy(products, (p) => p.sido);
  const rows = db.groups.filter((x) => gTotal[x.id]);
  const max = Math.max(1, ...Object.values(cell));
  const shown = cols.filter((c) => sTotal[c]);
  return (
    <div className="table-wrap matrix">
      <table>
        <thead><tr><th>제품군</th>{shown.map((c) => <th key={c} className="num">{c}</th>)}<th className="num">합계</th></tr></thead>
        <tbody>{rows.map((x) => (
          <tr key={x.id}><th className="rowh"><Pin family={db.family[x.family]} size={11} /> {x.label}</th>
            {shown.map((c) => { const v = cell[`${x.id}|${c}`] || 0, k = classOf(v, max); return <td key={c} className="num hm" style={v ? { background: RAMP[k], color: k >= 3 ? '#fff' : undefined } : undefined}>{v ? <button onClick={() => onCell(x.id, c === '해외' ? '해외' : c)} title={`${x.label} · ${c} ${v}종`}>{fmt(v, 0)}</button> : ''}</td>; })}
            <td className="num"><button className="link" onClick={() => onCell(x.id, '')}>{fmt(gTotal[x.id], 0)}</button></td></tr>))}
          <tr className="sum"><th>합계</th>{shown.map((c) => <td key={c} className="num">{fmt(sTotal[c], 0)}</td>)}<td className="num">{fmt(products.length, 0)}</td></tr>
        </tbody>
      </table>
      <p className="note pad">여러 공장이 한 인증을 함께 쓰는 제품은 공장이 있는 시도마다 셉니다. 그래서 시도 칸을 더하면 합계보다 클 수 있습니다.</p>
    </div>
  );
}

/** 규격(또는 시도)별 탄소발자국 범위: 점 = 제품, 굵은 눈금 = 중앙값 */
export function CarbonSpread({ products, group, db }) {
  const tip = useTip();
  const withC = products.filter((p) => p.carbon.cmp !== null);
  const uc = countBy(withC, (p) => p.carbon.unit);
  const units = Object.keys(uc).sort((a, b) => uc[b] - uc[a]);
  const [unitSel, setUnit] = useState('');
  const unit = unitSel && uc[unitSel] ? unitSel : units[0];
  const list = withC.filter((p) => p.carbon.unit === unit);
  if (!list.length) return <p className="none">탄소발자국 값이 있는 제품이 없습니다.</p>;
  const keys = countBy(list, specKey);
  const bySpec = Object.keys(keys).filter(Boolean).length >= 2;
  const keyOf = bySpec ? specKey : (p) => p.sido[0];
  const groups = Object.entries(countBy(list, keyOf)).map(([k]) => k).filter(Boolean)
    .sort((a, b) => (bySpec && +a && +b ? +a - +b : countBy(list, keyOf)[b] - countBy(list, keyOf)[a])).slice(0, 18);
  const vals = list.map((p) => p.carbon.cmp);
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.04 || hi * 0.05 || 1;
  const x0 = Math.max(0, lo - pad), x1 = hi + pad;
  const W = 520, L = 64, R = 56, rowH = 22, H = groups.length * rowH + 26;
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => x0 + (x1 - x0) * t);
  const name = (k) => (bySpec && /^\d/.test(k) ? `${k} MPa` : k);
  return (
    <div className="spread" ref={tip.ref} onMouseLeave={tip.hide}>
      {units.length > 1 && <div className="seg small" role="group" aria-label="단위">{units.map((u) => <button key={u} aria-pressed={unit === u} onClick={() => setUnit(u)}>kgCO₂e/{unitText(u)} <i>{uc[u]}</i></button>)}</div>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${bySpec ? '규격' : '시도'}별 탄소발자국 분포`}>
        {ticks.map((t, i) => <g key={i}><line className="grid" x1={X(t)} x2={X(t)} y1={4} y2={H - 20} /><text className="ax" x={X(t)} y={H - 6} textAnchor="middle">{sig(t)}</text></g>)}
        {groups.map((k, i) => {
          const ps = list.filter((p) => keyOf(p) === k), v = ps.map((p) => p.carbon.cmp), y = 12 + i * rowH, m = median(v);
          return <g key={k}>
            <text className="lab" x={L - 8} y={y + 4} textAnchor="end">{name(k)}</text>
            <line className="rng" x1={X(Math.min(...v))} x2={X(Math.max(...v))} y1={y} y2={y} />
            {ps.map((p) => <circle key={p.id} cx={X(p.carbon.cmp)} cy={y} r={3.5} className={p.scope === '저탄소제품' ? 'low' : ''} onMouseMove={(e) => tip.move(e, <><b>{p.company}</b><span>{p.product}</span><span>{sig(p.carbon.cmp)} kgCO₂e/{unitText(unit)} · {p.scope}</span></>)} />)}
            <line className="med" x1={X(m)} x2={X(m)} y1={y - 7} y2={y + 7} />
            <text className="n" x={W - R + 6} y={y + 4}>{sig(m)} <tspan>({ps.length})</tspan></text>
          </g>;
        })}
      </svg>
      <p className="legend-line"><span><i className="dot" />환경성적</span><span><i className="dot low" />저탄소제품</span><span><i className="tick" />중앙값 (괄호: 제품 수)</span><span className="dim">단위 kgCO₂e/{unitText(unit)}</span></p>
      {tip.el}
    </div>
  );
}

export function Expiry({ products }) {
  const now = new Date(), months = [];
  for (let i = 0; i < 12; i++) { const d = new Date(now.getFullYear(), now.getMonth() + i, 1); months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
  const c = countBy(products.filter((p) => p.end && !p.expired), (p) => p.end.slice(0, 7));
  const expired = products.filter((p) => p.expired).length;
  const max = Math.max(1, ...months.map((m) => c[m] || 0));
  const soon = products.filter((p) => p.soon).sort((a, b) => a.left - b.left);
  return (
    <>
      <div className="mbars" role="img" aria-label="월별 만료 예정 제품 수">{months.map((m) => <div key={m} title={`${m} 만료 ${c[m] || 0}종`}><b>{c[m] ? fmt(c[m], 0) : ''}</b><i style={{ height: `${((c[m] || 0) / max) * 100}%` }} /><span>{+m.slice(5)}월</span></div>)}</div>
      <p className="note">{expired ? `오늘 기준 이미 만료된 인증 ${fmt(expired, 0)}종이 포함되어 있습니다. ` : ''}만료일은 원자료({'인증 유효기간 종료일'}) 기준이며, 그 사이 갱신 인증을 받았을 수 있습니다.</p>
      {soon.length > 0 && <details className="soonlist"><summary>90일 안에 만료되는 제품 {soon.length}종</summary><ul className="log scroll">{soon.map((p) => <li key={p.id}><b>{p.company}</b><span>{p.product}</span><span>{ymd(p.end)} (D-{p.left})</span></li>)}</ul></details>}
    </>
  );
}

export function DataNotes({ db }) {
  const { funnel, precision } = db.meta;
  const steps = [['환경성적표지 유효인증 전체', funnel.total], ['생산재', funnel.production], ['건설자재로 분류', funnel.construction], ['국내 공장 주소 확인', funnel.construction - funnel.foreign]];
  const order = ['building', 'facility', 'near', 'road', 'ri', 'emd', 'sgg', 'none'];
  const ptotal = Object.values(precision).reduce((a, b) => a + b, 0) || 1;
  const foreign = db.products.filter((p) => p.foreign);
  return (
    <div className="two">
      <section className="card">
        <h2>데이터 출처와 분류</h2>
        <p className="note">{db.meta.file} · {db.meta.title}</p>
        <ul className="bars funnel">{steps.map(([l, v]) => <li key={l}><span>{l}</span><b>{fmt(v, 0)}</b><i style={{ width: `${(v / funnel.total) * 100}%` }} /></li>)}</ul>
        <p className="note">원자료의 '제품군'은 생산재·비내구재 같은 큰 구분뿐이라, 인증제품명으로 건설자재 제품군을 정했습니다(server/taxonomy.mjs). 화학원료·전자부품·종이·에너지 등은 뺐습니다.</p>
        <details><summary>건설자재에서 뺀 생산재 {db.excluded.length}종</summary><ul className="log scroll">{db.excluded.map((e, i) => <li key={i}><b>{e.company}</b><span>{e.product}</span></li>)}</ul></details>
        {foreign.length > 0 && <details><summary>해외 공장 제품 {foreign.length}종 (지도 미표시)</summary><ul className="log scroll">{foreign.map((p) => <li key={p.id}><b>{p.company}</b><span>{p.product}</span><span>{p.addressRaw}</span></li>)}</ul></details>}
      </section>
      <section className="card">
        <h2>공장 위치 정확도</h2>
        <p className="note">공장주소(국문)를 좌표로 바꾼 방법별 공장 수입니다. 자체 주소록(공공데이터 좌표) → OpenStreetMap 도로·건물 → 리·읍면동 중심 → 시군구 중심 순서로 찾았습니다.</p>
        <ul className="bars prec">{order.filter((k) => precision[k]).map((k) => <li key={k}><span>{PRECISION[k].label}</span><b>{fmt(precision[k], 0)}곳</b><i className={`p-${PRECISION[k].short}`} style={{ width: `${(precision[k] / ptotal) * 100}%` }} /></li>)}</ul>
        <p className="note">'시·군·구 중심'인 공장은 거리 계산 오차가 수 km 이상일 수 있어 공장 상세에 노란 표시가 붙습니다. 필터에서 숨길 수 있습니다.</p>
      </section>
    </div>
  );
}
