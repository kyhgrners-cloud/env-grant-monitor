import { useEffect, useState } from 'react';
import { api, EMPTY, fmt } from './lib.js';
import { CRITERIA, PRESETS } from './decide.js';
import { Chips, FacilityRow, label, Pin } from './parts.jsx';

const Chevron = () => <svg className="chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;

export function Panel({ title, side = 'left', wide, className = '', onClose, onHide, action, children }) {
  return (
    <section className={`panel ${side} ${wide ? 'wide' : ''} ${className}`} aria-label={title}>
      <header><h2>{title}</h2>{action}{onHide && <button className="hide" onClick={onHide}>{side === 'left' ? '‹ 숨기기' : '숨기기 ›'}</button>}<button className="pclose" onClick={onClose} aria-label={`${title} 닫기`}>×</button></header>
      <div className="pbody">{children}</div>
    </section>
  );
}

/** 누르면 세부 항목이 펼쳐지는 버튼 */
export function Acc({ title, summary, open: init = false, children }) {
  const [open, setOpen] = useState(init);
  return (
    <div className={`acc ${open ? 'open' : ''}`}>
      <button className="acch" aria-expanded={open} onClick={() => setOpen(!open)}><span>{title}</span>{!open && summary && <i>{summary}</i>}<Chevron /></button>
      {open && <div className="accb">{children}</div>}
    </div>
  );
}
const names = (list, ids) => (!ids.length ? '전체' : ids.length === 1 ? label(list, ids[0]) : `${label(list, ids[0])} 외 ${ids.length - 1}`);

export function FilterPanel({ meta, f, set, setF, n, counts, total, onClose }) {
  const toggle = (k, id) => set({ [k]: f[k].includes(id) ? f[k].filter((v) => v !== id) : [...f[k], id] });
  const extra = [f.powerOnly && '동력', f.lcaOnly && 'LCA', !f.hideMetal && '금속 포함'].filter(Boolean);
  return (
    <Panel title={`업체 ${total}곳`} onClose={onClose} action={n > 0 && <button className="link" onClick={() => setF(EMPTY)}>초기화</button>} className="accs">
      <Acc title="처리 방법" summary={names(meta.methods, f.methods)}>
        <ul className="opts">{meta.methods.filter((m) => m.id !== 'recovery' || !f.hideMetal).map((m) => {
          const c = counts.methods[m.id] || 0, on = f.methods.includes(m.id);
          return <li key={m.id}><button aria-pressed={on} disabled={!c && !on} onClick={() => toggle('methods', m.id)} title={m.desc}><Pin method={m.id} meta={meta} size={13} /><span>{m.label}</span><i>{c}</i></button></li>;
        })}</ul>
      </Acc>
      <Acc title="설비·공정" summary={names(meta.processes, f.procs)}>
        <div className="seg small full" role="group" aria-label="여러 공정을 골랐을 때"><button aria-pressed={f.procMode === 'all'} onClick={() => set({ procMode: 'all' })}>모두 보유</button><button aria-pressed={f.procMode === 'any'} onClick={() => set({ procMode: 'any' })}>하나라도</button></div>
        <ol className="opts flow">{meta.processes.map((x) => {
          const c = counts.procs[x.id] || 0, on = f.procs.includes(x.id);
          return <li key={x.id}><button aria-pressed={on} disabled={!c && !on} onClick={() => toggle('procs', x.id)}><span className="dot" /><span>{x.label}</span><i>{c}</i></button></li>;
        })}</ol>
      </Acc>
      <Acc title="재질" summary={names(meta.materials, f.materials)}><Chips options={meta.materials} value={f.materials} counts={counts.materials} onChange={(v) => set({ materials: v })} /></Acc>
      <Acc title="지역" summary={names([], f.sido)}><Chips options={meta.sido.filter((x) => counts.sido[x] || f.sido.includes(x))} value={f.sido} counts={counts.sido} onChange={(v) => set({ sido: v })} /></Acc>
      <Acc title="추가 조건" summary={extra.join(', ') || '없음'}>
        <label className="check"><input type="checkbox" checked={f.hideMetal} onChange={(ev) => set({ hideMetal: ev.target.checked })} />귀금속·유가금속 회수 추정 숨기기</label>
        <label className="check"><input type="checkbox" checked={f.powerOnly} onChange={(ev) => set({ powerOnly: ev.target.checked })} />설비 동력 등록 업체만</label>
        <label className="check"><input type="checkbox" checked={f.lcaOnly} onChange={(ev) => set({ lcaOnly: ev.target.checked })} />LCA 등록 업체만</label>
      </Acc>
    </Panel>
  );
}

export function ListPanel({ all, listed, filtered, radius, inView, setInView, meta, selected, lcaIds, setF, onPick, onClose }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const match = (x) => { const s = `${x.name} ${x.address}`.toLowerCase(); return t.every((k) => s.includes(k)); };
  // 검색할 때는 화면 범위와 상관없이 찾는다.
  const rows = t.length ? filtered.filter(match) : listed;
  const hidden = t.length ? all.filter(match).length - rows.length : 0;
  return (
    <Panel title={`${t.length ? '검색' : radius.center ? '반경 안' : inView ? '화면 안' : '전체'} ${rows.length}곳`} onClose={onClose} className="flush"
      action={!radius.center && !t.length && <label className="check"><input type="checkbox" checked={inView} onChange={(ev) => setInView(ev.target.checked)} />화면 안만</label>}>
      <label className="psearch"><span className="sr">기업 검색</span><input type="search" className="field" placeholder="기업명이나 주소 검색" value={q} onChange={(ev) => setQ(ev.target.value)} /></label>
      {hidden > 0 && <p className="note pad">필터에 가려진 {hidden}곳이 더 있습니다. <button className="link" onClick={() => setF({ ...EMPTY, hideMetal: false })}>필터 해제</button></p>}
      {rows.length === 0 && <p className="none">{t.length ? '일치하는 기업이 없습니다.' : filtered.length ? '이 화면에는 업체가 없습니다. 지도를 축소해 보세요.' : '조건에 맞는 업체가 없습니다. 필터를 줄여 보세요.'}</p>}
      {rows.map((x) => <FacilityRow key={x.id} f={x} meta={meta} selected={x.id === selected} distance={x.distance} hasLca={lcaIds.has(x.id)} onSelect={() => onPick(x)} />)}
    </Panel>
  );
}

export function SettingsPanel({ mode, setMode, basemap, setBasemap, radius, setRadius, picking, setPicking, onClose }) {
  return (
    <Panel title="지도 설정" onClose={onClose} className="auto">
      <h3>업체 표시</h3>
      <div className="seg full">{[['cluster', '묶어 보기'], ['points', '전체 점'], ['heat', '밀집도']].map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}</div>
      <h3>배경 지도</h3>
      <div className="seg full">{[['light', '밝은 지도'], ['detail', '상세 지도']].map(([k, l]) => <button key={k} aria-pressed={basemap === k} onClick={() => setBasemap(k)}>{l}</button>)}</div>
      <h3>반경 검색</h3>
      {radius.center ? <>
        <label className="slider"><span>{radius.label}<b>{radius.km} km</b></span><input type="range" min="5" max="150" step="5" value={radius.km} onChange={(ev) => setRadius((r) => ({ ...r, km: +ev.target.value }))} /></label>
        <button className="wide" onClick={() => setRadius((r) => ({ ...r, center: null }))}>반경 해제</button>
      </> : <button className="wide" aria-pressed={picking === 'radius'} onClick={() => setPicking(picking === 'radius' ? null : 'radius')}>{picking === 'radius' ? '지도에서 중심을 누르세요' : '중심 찍기'}</button>}
    </Panel>
  );
}

const LEVEL = { building: () => '건물 위치', near: (d) => `같은 도로의 가까운 건물 기준, 약 ${d.errorM}m 차이 추정`, road: () => '도로 위치(건물번호 미확인). 실제와 차이가 클 수 있습니다', manual: () => '지도에서 직접 지정한 위치' };

/** 도로명주소 검색: 입력 중에는 자체 주소록만, 검색 버튼을 누르면 외부 지도까지 찾는다 */
function AddressField({ dest, setDest, picking, setPicking }) {
  const [q, setQ] = useState(dest?.query || dest?.label || '');
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [typing, setTyping] = useState(false);
  useEffect(() => { if (dest) { setQ(dest.query || dest.label); setTyping(false); setList(null); setMsg(''); } }, [dest?.query, dest?.label]);
  useEffect(() => {
    if (!typing || q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => api('/address/suggest', { method: 'POST', body: { q } }).then((r) => live && setList(r), () => {}), 200);
    return () => { live = false; clearTimeout(t); };
  }, [q, typing]);
  const search = async () => {
    if (!q.trim()) return;
    setTyping(false); setBusy(true); setMsg(''); setList(null);
    try {
      const r = await api('/address/search', { method: 'POST', body: { q } });
      if (r.results.length === 1) choose(r.results[0]);
      else { setList(r.results); if (!r.results.length) setMsg('주소를 찾지 못했습니다. 시·군·구와 도로명을 확인하거나 지도에서 직접 찍으세요.'); }
      if (r.notes.length) setMsg((m) => m || r.notes.join(', '));
    } catch (er) { setMsg(er.message); }
    setBusy(false);
  };
  const choose = (x) => { setList(null); setTyping(false); setDest({ ...x, query: x.level === 'building' ? x.label : q.trim() }); };
  return (
    <div className="addr">
      <form onSubmit={(ev) => { ev.preventDefault(); search(); }}>
        <input className="field" type="text" autoComplete="off" aria-label="도착지 도로명주소" placeholder="도로명주소 입력" value={q} onChange={(ev) => { setQ(ev.target.value); setTyping(true); setMsg(''); if (ev.target.value.trim().length < 2) setList(null); }} />
        <button className="primary" disabled={busy || !q.trim()}>{busy ? '찾는 중' : '검색'}</button>
      </form>
      {list?.length > 0 && <ul className="sugs" aria-label="주소 후보">{list.map((x, i) => <li key={i}><button onClick={() => choose(x)}>{x.label}<span>{x.level === 'building' ? x.source : LEVEL[x.level](x)}</span></button></li>)}</ul>}
      {msg && <p className="note" role="status">{msg}</p>}
      {dest && <div className="destbox"><b>{dest.query || dest.label}</b><span>{LEVEL[dest.level]?.(dest)}</span><span className="ll">위도 {dest.lat.toFixed(5)} · 경도 {dest.lng.toFixed(5)}</span></div>}
      <button className="link" onClick={() => setPicking(picking === 'dest' ? null : 'dest')}>{picking === 'dest' ? '지도를 누르세요' : '지도에서 직접 찍기'}</button>
    </div>
  );
}

export function DecidePanel({ meta, f, set, counts, dest, setDest, picking, setPicking, o, setO, weights, setWeights, total, factors, ran, onRun, onHide, onClose, onResult, hasResult }) {
  const [cond, setCond] = useState(true);
  const sum = CRITERIA.reduce((a, c) => a + weights[c.id], 0);
  const num = (k) => ({ type: 'number', step: 'any', min: 0, value: o[k], onChange: (ev) => setO({ ...o, [k]: ev.target.value === '' ? 0 : Math.max(0, +ev.target.value) }) });
  const preset = Object.entries(PRESETS).find(([, x]) => CRITERIA.every((c) => x.w[c.id] === weights[c.id]))?.[0];
  const truck = factors.find((x) => x.id === 'truck')?.value;
  const others = [f.procs.length && `설비 ${f.procs.length}개`, f.q && `검색어 "${f.q}"`, f.powerOnly && '동력 등록', f.lcaOnly && 'LCA 등록'].filter(Boolean);
  return (
    <Panel title="최적 업체 찾기" onClose={onClose} onHide={hasResult ? onHide : undefined} wide className="decide-in">
      <h3><b className="step">1</b>도착지</h3>
      <AddressField {...{ dest, setDest, picking, setPicking }} />

      <div className="h3row"><h3><b className="step">2</b>출발 기업 조건</h3><button className="link" aria-expanded={cond} onClick={() => setCond(!cond)}>{cond ? '숨기기' : '보이기'}</button></div>
      {cond ? <div className="conds">
        <h4>지역</h4><Chips options={meta.sido.filter((x) => counts.sido[x] || f.sido.includes(x))} value={f.sido} counts={counts.sido} onChange={(v) => set({ sido: v })} />
        <h4>재질</h4><Chips options={meta.materials} value={f.materials} counts={counts.materials} onChange={(v) => set({ materials: v })} />
        <h4>재활용 방식</h4><Chips options={meta.methods.filter((m) => m.id !== 'recovery' || !f.hideMetal)} value={f.methods} counts={counts.methods} onChange={(v) => set({ methods: v })} meta={meta} />
      </div> : <p className="note">지역 {names([], f.sido)} · 재질 {names(meta.materials, f.materials)} · 방식 {names(meta.methods, f.methods)}</p>}
      {others.length > 0 && <p className="note">함께 적용 중: {others.join(', ')} <button className="link" onClick={() => set({ procs: [], q: '', powerOnly: false, lcaOnly: false })}>해제</button></p>}

      <Acc title={<><b className="step">3</b>수송 조건</>} summary={`${o.tons}t · ${o.maxKm}km`}>
        <div className="latlng"><label>수송량 (t)<input className="field" {...num('tons')} /></label><label>최대 거리 (km)<input className="field" {...num('maxKm')} /></label></div>
        <div className="seg full" role="group" aria-label="탄소 범위"><button aria-pressed={o.scope === 'transport'} onClick={() => setO({ ...o, scope: 'transport' })}>수송만</button><button aria-pressed={o.scope === 'all'} onClick={() => setO({ ...o, scope: 'all' })}>수송 + 처리</button></div>
        <p className="note">{o.scope === 'transport' ? '차량이 같으면 탄소는 거리에 비례합니다. 업체별 차이까지 보려면 수송 + 처리를 고르세요.' : '처리 탄소는 검토·확정된 LCA, 없으면 처리 방법별 기본값을 씁니다. 둘 다 없는 업체는 빠집니다.'}</p>
        <div className="seg full"><button aria-pressed={o.vehicle === 'tkm'} onClick={() => setO({ ...o, vehicle: 'tkm' })}>톤·km 계수</button><button aria-pressed={o.vehicle === 'fuel'} onClick={() => setO({ ...o, vehicle: 'fuel' })}>연비 입력</button></div>
        {o.vehicle === 'tkm' ? <p className="note">{truck === null || truck === undefined ? '화물차 계수가 비어 있습니다. LCA 관리에서 입력하세요.' : `${truck} kgCO₂e/t·km (LCA 관리에서 변경)`}</p> : <>
          <div className="latlng"><label>연비 (km/L)<input className="field" {...num('kmPerL')} /></label><label>1회 적재 (t)<input className="field" {...num('payload')} /></label></div>
          <label className="check"><input type="checkbox" checked={o.roundTrip} onChange={(ev) => setO({ ...o, roundTrip: ev.target.checked })} />빈 차 왕복 포함</label>
          <p className="note">예시값이니 실제 차량 값으로 바꾸세요.</p></>}
        <label className="inline">직선거리 우회계수<input className="field u" {...num('detour')} /></label>
      </Acc>

      <Acc title={<><b className="step">4</b>중요도</>} summary={preset ? PRESETS[preset].label : '직접 설정'} open>
        <div className="seg full">{Object.entries(PRESETS).map(([k, x]) => <button key={k} aria-pressed={preset === k} onClick={() => setWeights(x.w)}>{x.label}</button>)}</div>
        {CRITERIA.map((c) => (
          <label key={c.id} className="slider" title={c.hint}><span>{c.label}<b>{sum ? Math.round((weights[c.id] / sum) * 100) : 0}%</b></span>
            <input type="range" min="0" max="100" step="5" value={weights[c.id]} onChange={(ev) => setWeights({ ...weights, [c.id]: +ev.target.value })} aria-label={`${c.label} 중요도`} /></label>
        ))}
      </Acc>
      <div className="runbar">{ran && hasResult ? <button className="primary wide only-mobile" onClick={onResult}>결과 보기</button> : <button className="primary wide" disabled={!dest || !total} onClick={onRun}>{dest ? `${total}곳에서 최적 기업 찾기` : '도착지 주소를 먼저 검색하세요'}</button>}</div>
    </Panel>
  );
}

export function ResultPanel({ res, meta, pick, setPick, o, weights, roadMode, setRoadMode, roadState, setMaxKm, onDetail, onCsv, onClose, onHide, onInputs }) {
  const { rows, best, excluded, carbonReady } = res;
  const sum = CRITERIA.reduce((a, c) => a + weights[c.id], 0);
  const val = { distance: (r) => `${fmt(r.km)} km`, carbon: (r) => (r.carbon === null ? '계수 없음' : `${fmt(r.carbon)} kgCO₂e`), focus: (r) => `${fmt(r.focus * 100, 0)}%`, trust: (r) => `${fmt(r.trust * 100, 0)}점` };
  const ex = [excluded.same && `도착지에 있는 업체 ${excluded.same}곳`, excluded.far && `거리 초과 ${excluded.far}곳`, excluded.noRoad && `도로 연결 없음 ${excluded.noRoad}곳`, excluded.noProcess && `처리 탄소 정보 없음 ${excluded.noProcess}곳`].filter(Boolean);
  const mixed = o.scope === 'all' && new Set(rows.map((r) => r.f.method)).size > 1;
  return (
    <Panel title={`추천 ${rows.length}곳`} side="right" onClose={onClose} onHide={onHide} className="decide-out" action={rows.length > 0 && <button className="link" onClick={onCsv}>CSV</button>}>
      <button className="link only-mobile" onClick={onInputs}>← 조건 바꾸기</button>
      <div className="seg full" role="group" aria-label="거리 기준"><button aria-pressed={!roadMode} onClick={() => setRoadMode(false)}>직선 추정</button><button aria-pressed={roadMode} onClick={() => setRoadMode(true)}>{roadState.busy ? '도로거리 계산 중' : '실제 도로거리'}</button></div>
      <p className="note">{roadState.error ? `${roadState.error}. 직선 추정값을 표시합니다.` : roadMode ? (roadState.ready ? '도로망 최단시간 경로 기준입니다(OSRM).' : '도로거리를 받는 동안 직선 추정값을 표시합니다.') : `직선거리 × ${o.detour} 추정입니다. 실제 도로거리를 고르면 도착지 좌표가 OSRM 서버로 전송됩니다.`}</p>
      {!carbonReady && <p className="flags-one">화물차 배출계수가 비어 있어 탄소를 뺀 점수입니다.</p>}
      {!rows.length ? <div className="empty"><p>조건 안에 업체가 없습니다. {res.nearestFar ? `가장 가까운 업체는 ${res.nearestFar.name}, ${fmt(res.nearestFar.km, 0)} km입니다.` : '필터를 줄여 보세요.'}</p>{res.nearestFar && <button className="primary" onClick={() => setMaxKm(Math.ceil((res.nearestFar.km * 1.5) / 10) * 10)}>최대 거리를 {Math.ceil((res.nearestFar.km * 1.5) / 10) * 10} km로 늘리기</button>}</div> : <>
        <div className="winners">{[['종합 1위', best.score, val.distance], ['최소 거리', best.distance, val.distance], ['최소 탄소', best.carbon, val.carbon]].map(([t, r, v]) => r && <button key={t} aria-pressed={pick === r.f.id} onClick={() => setPick(r.f.id)}><span>{t}</span><b>{r.f.name}</b><i>{t === '종합 1위' ? `${fmt(r.score, 0)}점` : v(r)}</i></button>)}</div>
        {o.scope === 'all' && rows.length > 2 && <Scatter rows={rows} pick={pick} setPick={setPick} />}
        {o.scope === 'all' && rows.every((r) => r.proc.source === 'default') && <p className="note">모든 후보가 처리 방법 기본값을 쓰고 있어 같은 방법끼리는 처리 탄소가 같습니다. LCA를 등록해 검토하면 업체별 차이가 반영됩니다.</p>}
        {mixed && <p className="note">처리 방법이 다른 업체가 섞여 있습니다. 중간 가공처럼 재생원료까지 만들지 않는 곳은 처리 탄소가 낮게 보일 수 있습니다.</p>}
        <ol className="ranks">{rows.slice(0, 30).map((r, i) => {
          const open = pick === r.f.id;
          return (
            <li key={r.f.id} className={open ? 'open' : ''}>
              <button className="rk" aria-expanded={open} onClick={() => setPick(open ? null : r.f.id)}>
                <b className="no">{i + 1}</b>
                <span><strong><Pin method={r.f.method} meta={meta} size={13} /> {r.f.name}</strong><span className="sub">{fmt(r.km)} km{r.min !== null && ` · ${r.min}분`} · {val.carbon(r)}</span></span>
                <b className="sc">{fmt(r.score, 0)}</b>
                <i className="meter"><i style={{ width: `${r.score}%` }} /></i>
              </button>
              {open && <div className="why">
                <table><tbody>{CRITERIA.map((c) => <tr key={c.id}><th>{c.label}</th><td>{val[c.id](r)}</td><td><i className="meter"><i style={{ width: `${r.s[c.id] * 100}%` }} /></i></td><td className="num">+{fmt(sum ? (r.s[c.id] * (c.id === 'carbon' && !carbonReady ? 0 : weights[c.id]) / (res.total || 1)) * 100 : 0)}</td></tr>)}</tbody></table>
                <p className="note">수송 {r.transport === null ? '–' : `${fmt(r.transport)} kg`}{o.scope === 'all' && ` + 처리 ${fmt(r.process)} kg (${r.proc.source === 'lca' ? `${r.proc.year}년 LCA${r.proc.missing ? `, 제외 ${r.proc.missing}건` : ''}` : '처리 방법 기본값'})`}</p>
                <p className="note">{r.f.sido} {r.f.sigungu} · {r.f.processes.map((p) => label(meta.processes, p)).join(' → ')}</p>
                <p className="note">중요도 조합 286가지 중 <b>{fmt(r.stability * 100, 0)}%</b>에서 1위{r.pareto && rows.length > 1 && ' · 거리와 탄소가 모두 더 나은 업체 없음'}</p>
                <button onClick={() => onDetail(r.f.id)}>업체 상세</button>
              </div>}
            </li>);
        })}</ol>
        {rows.length > 30 && <p className="note">30위까지 표시했습니다. 전체는 CSV로 받을 수 있습니다.</p>}
      </>}
      {ex.length > 0 && <p className="note exline">제외: {ex.join(', ')}</p>}
    </Panel>
  );
}

function Scatter({ rows, pick, setPick }) {
  const W = 308, H = 168, L = 44, B = 26, T = 8, R = 10;
  const xs = rows.map((r) => r.km), ys = rows.map((r) => r.carbon);
  const ext = (a) => { const lo = Math.min(...a), hi = Math.max(...a), p = (hi - lo) * 0.08 || 1; return [Math.max(0, lo - p), hi + p]; };
  const [x0, x1] = ext(xs), [y0, y1] = ext(ys);
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R), Y = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - B - T);
  const front = rows.filter((r) => r.pareto).sort((a, b) => a.km - b.km);
  return (
    <figure className="scatter">
      <figcaption>거리 × 탄소 <span><i />거리와 탄소가 모두 더 나은 업체 없음</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="수송거리와 탄소발자국 분포">
        {[0, 0.5, 1].map((t) => { const y = y0 + (y1 - y0) * t, x = x0 + (x1 - x0) * t; return <g key={t}><line x1={L} x2={W - R} y1={Y(y)} y2={Y(y)} /><text x={L - 6} y={Y(y) + 3} textAnchor="end">{fmt(y, 0)}</text><text x={X(x)} y={H - B + 14} textAnchor={t === 0 ? 'start' : t === 1 ? 'end' : 'middle'}>{fmt(x, 0)}{t === 1 ? ' km' : ''}</text></g>; })}
        {front.length > 1 && <polyline points={front.map((r) => `${X(r.km)},${Y(r.carbon)}`).join(' ')} />}
        {[...rows].reverse().map((r) => <circle key={r.f.id} className={`${r.pareto ? 'p' : ''} ${pick === r.f.id ? 'on' : ''}`} cx={X(r.km)} cy={Y(r.carbon)} r={pick === r.f.id ? 6.5 : 4.5} onClick={() => setPick(r.f.id)}><title>{`${r.f.name}: ${fmt(r.km)} km, ${fmt(r.carbon)} kgCO₂e`}</title></circle>)}
      </svg>
    </figure>
  );
}
