import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { activeCount, api, applyFilters, countBy, distanceKm, downloadCsv, EMPTY, asset } from './lib.js';
import { CRITERIA, DEFAULTS, evaluate, PRESETS } from './decide.js';
import MapView, { fitKorea, fitPoints, fitTo } from './MapView.jsx';
import { Chips, Detail, label, Pin } from './parts.jsx';
import { DecidePanel, FilterPanel, ListPanel, ResultPanel, SettingsPanel } from './panels.jsx';
import LcaView from './LcaView.jsx';
import DataView from './DataView.jsx';

const VIEWS = [['map', '지도'], ['list', '업체 목록'], ['lca', 'LCA 관리'], ['data', '데이터 현황']];
const readHash = () => { const [v, q] = location.hash.slice(1).split('?'); return { view: VIEWS.some((x) => x[0] === v) ? v : 'map', id: new URLSearchParams(q).get('id') }; };

export default function App() {
  const [db, setDb] = useState(null);
  const [error, setError] = useState('');
  const [{ view, id: selected }, setNav] = useState(readHash);
  const [f, setF] = useState(EMPTY);
  const [bounds, setBounds] = useState(null);
  const [inView, setInView] = useState(true);
  const [mode, setMode] = useState('cluster');
  const [basemap, setBasemap] = useState('light');
  const [radius, setRadius] = useState({ center: null, km: 30, label: '' });
  const [lcaEdit, setLcaEdit] = useState(null);
  const [panel, setPanel] = useState(null);
  const [picking, setPicking] = useState(null);
  const [dest, setDestRaw] = useState(null);
  const [ran, setRan] = useState(false);
  const [hideL, setHideL] = useState(false);
  const [hideR, setHideR] = useState(false);
  const [opt, setOpt] = useState(DEFAULTS);
  const [weights, setWeights] = useState(PRESETS.balanced.w);
  const [pick, setPick] = useState(null);
  const [roadMode, setRoadMode] = useState(false);
  const [road, setRoad] = useState({ key: '', data: null, busy: false, error: '' });
  const [line, setLine] = useState(null);
  const [showResult, setShowResult] = useState(false);
  const [deepTick, setDeepTick] = useState(0);
  const mapRef = useRef(null);
  const pendingRegion = useRef(null);
  // 지도는 처음 보일 때 만든다(숨은 상태에서 만들면 크기가 0이라 전국 화면 맞춤이 깨진다).
  const seen = useRef(false);
  if (view === 'map') seen.current = true;

  const load = useCallback(async () => {
    try {
      const [facilities, meta, status, lca, factors] = await Promise.all(['/facilities', '/meta', '/status', '/lca', '/factors'].map((p) => api(p)));
      setDb({ facilities, meta, status, lca, factors }); setError('');
    } catch (e) { setError(e.message); }
  }, []);
  const reloadLca = useCallback(async () => { const [lca, factors] = await Promise.all([api('/lca'), api('/factors')]); setDb((d) => ({ ...d, lca, factors })); }, []);
  useEffect(() => { load(); const t = setInterval(load, 10 * 60e3); return () => clearInterval(t); }, [load]);
  useEffect(() => { const h = () => setNav(readHash()); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, []);
  const go = useCallback((v, id) => { location.hash = id ? `${v}?id=${id}` : v; }, []);

  const lcaIds = useMemo(() => new Set(db?.lca.map((r) => r.facility_id)), [db?.lca]);
  const filtered = useMemo(() => (db ? applyFilters(db.facilities, f, lcaIds) : []), [db, f, lcaIds]);
  const counts = useMemo(() => {
    if (!db) return {};
    const c = (skip, get) => countBy(applyFilters(db.facilities, f, lcaIds, skip), get);
    // '모두 보유' 조건에서는 이미 고른 공정과 함께 보유한 업체 수를 보여준다.
    return { methods: c('methods', (x) => x.methods), procs: c(f.procMode === 'any' ? 'procs' : undefined, (x) => x.processes), materials: c('materials', (x) => x.materials), sido: c('sido', (x) => x.sido) };
  }, [db, f, lcaIds]);
  const onMap = useMemo(() => (radius.center ? filtered.filter((x) => x.lat && distanceKm(radius.center, x) <= radius.km) : filtered), [filtered, radius]);
  const listed = useMemo(() => {
    let l = onMap;
    if (radius.center) l = l.map((x) => ({ ...x, distance: distanceKm(radius.center, x) })).sort((a, b) => a.distance - b.distance);
    else if (inView && bounds) l = l.filter((x) => x.lat && bounds.contains([x.lng, x.lat]));
    return l;
  }, [onMap, radius, inView, bounds]);

  // ── 최적 업체 찾기 ──
  const deciding = panel === 'decide';
  const setDest = useCallback((p) => { setDestRaw(p); setPicking(null); setPick(null); setLine(null); }, []);
  const okDest = dest && dest.lat > 33 && dest.lat < 38.7 && dest.lng > 124.5 && dest.lng < 131;
  // 도로거리는 직선거리보다 짧을 수 없으므로 최대 거리 안의 업체만 요청한다.
  const roadIds = useMemo(() => (okDest ? filtered.filter((x) => x.lat && distanceKm(dest, x) <= opt.maxKm).map((x) => x.id) : []), [filtered, dest, okDest, opt.maxKm]);
  const roadKey = okDest ? `${dest.lat},${dest.lng}:${roadIds.join()}` : '';
  useEffect(() => {
    if (!deciding || !ran || !roadMode || !roadIds.length || road.key === roadKey) return;
    let live = true;
    const t = setTimeout(async () => {
      setRoad((r) => ({ ...r, busy: true, error: '' }));
      try { const data = await api('/route', { method: 'POST', body: { dest: { lat: dest.lat, lng: dest.lng }, ids: roadIds } }); if (live) setRoad({ key: roadKey, data, busy: false, error: '' }); }
      catch (e) { if (live) setRoad({ key: roadKey, data: null, busy: false, error: e.message }); }
    }, 400);
    return () => { live = false; clearTimeout(t); setRoad((r) => ({ ...r, busy: false })); };
  }, [deciding, ran, roadMode, roadKey]);
  const roadReady = roadMode && road.key === roadKey && !!road.data;
  const res = useMemo(() => (deciding && ran && okDest && db ? evaluate({ list: filtered, dest, road: roadReady ? road.data : null, o: opt, weights, factors: db.factors, lca: db.lca }) : null), [deciding, ran, okDest, db, filtered, dest, roadReady, road.data, opt, weights]);
  const pickId = res?.rows.some((r) => r.f.id === pick) ? pick : res?.rows[0]?.f.id ?? null;
  useEffect(() => {
    setLine(null);
    if (!roadReady || !pickId) return;
    let live = true;
    api('/route/line', { method: 'POST', body: { dest: { lat: dest.lat, lng: dest.lng }, id: pickId } }).then((g) => live && setLine(g), () => {});
    return () => { live = false; };
  }, [roadReady, pickId, roadKey]);
  const plan = useMemo(() => {
    if (!deciding || !okDest) return null;
    if (!res) return { dest, top: [], pick: null, main: null };
    const top = res.rows.map((r, i) => ({ id: r.f.id, name: r.f.name, lat: r.f.lat, lng: r.f.lng, rank: i + 1 })).filter((t) => t.rank <= 5 || t.id === pickId);
    return { dest, top, pick: pickId, main: line };
  }, [res, dest, okDest, deciding, pickId, line]);
  const candidates = useMemo(() => (res ? res.rows.map((r) => r.f) : null), [res]);
  const padding = { top: 76, bottom: innerWidth <= 860 && (panel || selected) ? Math.round(innerHeight * 0.52) : 36, left: innerWidth <= 860 ? 30 : panel === 'decide' ? (hideL && res ? 60 : 284) : panel ? 262 : 40, right: innerWidth <= 860 ? 30 : selected ? 330 : res && !hideR ? 316 : 64 };
  const padRef = useRef(padding); padRef.current = padding;
  // 주소를 고르면 그 위치로, 결과가 나오면 도착지와 상위 업체가 함께 보이게 맞춘다.
  useEffect(() => {
    if (!deciding || !okDest || res || dest.level === 'manual') return;
    const t = setTimeout(() => mapRef.current && fitPoints(mapRef.current, [dest], padRef.current), 60);
    return () => clearTimeout(t);
  }, [dest?.lat, dest?.lng, deciding]);
  useEffect(() => {
    if (!res?.rows.length || !mapRef.current) return;
    const t = setTimeout(() => mapRef.current && fitPoints(mapRef.current, [dest, ...res.rows.slice(0, 5).map((r) => r.f)], padRef.current), 60);
    return () => clearTimeout(t);
  }, [dest?.lat, dest?.lng, deciding, !!res?.rows.length]);
  const changeRoad = (on) => { if (on) setRoad((r) => (r.error ? { key: '', data: null, busy: false, error: '' } : r)); setRoadMode(on); };
  const toggle = (k) => {
    const next = panel === k ? null : k;
    setPanel(next);
    setPicking(null);
    if (next === 'decide') { setShowResult(false); setHideL(false); if (selected) go('map'); }
  };
  const decisionCsv = () => downloadCsv('최적업체_선정결과.csv',
    ['순위', '업체명', '종합점수', '거리(km)', '소요시간(분)', '수송 탄소(kgCO2e)', '처리 탄소(kgCO2e)', '평가 탄소(kgCO2e)', '플라스틱 전문도', '데이터 신뢰도', '1위 유지 비율', '주소', '위도', '경도'],
    [...res.rows.map((r, i) => [i + 1, r.f.name, r.score.toFixed(1), r.km.toFixed(2), r.min ?? '', r.transport?.toFixed(2) ?? '', r.process?.toFixed(2) ?? '', r.carbon?.toFixed(2) ?? '', r.focus.toFixed(3), r.trust.toFixed(2), r.stability.toFixed(3), r.f.address, r.f.lat, r.f.lng]),
      [], ['산정 조건'], ['도착지', dest.query || dest.label], ['도착지 좌표', `${dest.lat}, ${dest.lng}`], ['출발 기업 조건', `지역 ${f.sido.join('+') || '전체'} / 재질 ${f.materials.map((m) => label(db.meta.materials, m)).join('+') || '전체'} / 방식 ${f.methods.map((m) => label(db.meta.methods, m)).join('+') || '전체'}`], ['수송량(t)', opt.tons], ['최대 거리(km)', opt.maxKm], ['거리 기준', roadReady ? 'OSRM 도로거리' : `직선거리 × ${opt.detour}`], ['탄소 범위', opt.scope === 'all' ? '수송+처리' : '수송만'],
      ['차량', opt.vehicle === 'fuel' ? `연비 ${opt.kmPerL} km/L, 적재 ${opt.payload} t, 왕복 ${opt.roundTrip ? '포함' : '미포함'}` : `${db.factors.find((x) => x.id === 'truck')?.value ?? '미설정'} kgCO2e/t·km`],
      ...CRITERIA.map((c) => [`중요도: ${c.label}`, weights[c.id]])]);

  const set = (patch) => setF((o) => ({ ...o, ...patch }));
  const current = selected && db?.facilities.find((x) => x.id === selected);
  const region = useCallback(async (sido) => {
    const map = mapRef.current;
    if (!map) return;
    if (!sido) return fitKorea(map, padRef.current);
    const g = await fetch(asset('geo/sido.json')).then((r) => r.json());
    fitTo(map, g.features.filter((x) => x.properties.sido === sido), padRef.current);
  }, []);
  const locate = useCallback((x) => { if (x.lat) mapRef.current?.easeTo({ center: [x.lng, x.lat], zoom: Math.max(mapRef.current.getZoom(), 13), duration: 900, offset: innerWidth > 860 ? [-40, 0] : [0, -120] }); }, []);
  const select = useCallback((id) => { if (res) { setPick(id); setHideR(false); } else { go('map', id); if (innerWidth <= 860) setPanel(null); } }, [go, !!res]);
  // 목록 화면에서 업체를 고르면 지도가 열린 뒤 그 위치로 이동한다.
  useEffect(() => {
    if (view !== 'map' || !pendingRegion.current) return;
    const x = pendingRegion.current; pendingRegion.current = null;
    let tries = 0;
    const t = setInterval(() => {
      if (mapRef.current?.isStyleLoaded()) { mapRef.current.resize(); locate(x); clearInterval(t); } else if (++tries > 60) clearInterval(t);
    }, 150);
  }, [view, selected, locate, deepTick]);
  // 업체 주소(#map?id=…)로 바로 들어오면 그 위치를 보여준다.
  const deep = useRef(false);
  useEffect(() => {
    if (!db || deep.current) return;
    deep.current = true;
    const x = selected && db.facilities.find((y) => y.id === selected);
    if (x) { pendingRegion.current = x; setDeepTick((n) => n + 1); }
  }, [db]);
  useEffect(() => { if (view === 'map') setTimeout(() => mapRef.current?.resize(), 0); }, [view]);

  if (error && !db) return <div className="center"><h1>데이터를 불러오지 못했습니다</h1><p>{error}</p><button className="primary" onClick={load}>다시 시도</button></div>;
  if (!db) return <div className="center splash"><img src={asset('img/mood-ocean.jpg')} alt="" /><p>업체 데이터를 불러오는 중입니다</p></div>;
  const { meta } = db;
  const n = activeCount(f);
  const openLca = (e) => { setLcaEdit(e); go('lca'); };

  return (
    <div className="app">
      <header className="top">
        <a className="brand" href="#map"><img src={asset('img/icon.svg')} alt="" width="24" height="24" />폐플라스틱 순환지도</a>
        <nav aria-label="주요 화면">{VIEWS.map(([k, l]) => <a key={k} href={`#${k}`} aria-current={view === k ? 'page' : undefined} onClick={() => k === 'lca' && setLcaEdit(null)}>{l}</a>)}</nav>
        <label className="search"><span className="sr">검색</span><input type="search" placeholder="업체명, 주소, 설비 검색" value={f.q} onChange={(e) => { set({ q: e.target.value }); if (view !== 'map' && view !== 'list') go('list'); }} /></label>
      </header>

      <main className="map-area" hidden={view !== 'map'}>
        {seen.current && <MapView {...{ list: candidates || onMap, methods: meta.methods, selected: plan ? pickId : selected, basemap, radius: deciding ? { ...radius, center: null } : radius, setRadius, mapRef, picking, setPicking, plan, setDest, padding }} mode={deciding ? 'points' : mode} onSelect={select} onBounds={setBounds} onRegion={region} />}

        <div className="toolbar" role="toolbar" aria-label="지도 도구">
          <button aria-pressed={panel === 'filter'} onClick={() => toggle('filter')}>필터{n > 0 && <i>{n}</i>}</button>
          <button aria-pressed={panel === 'list'} onClick={() => toggle('list')}>목록<i>{onMap.length}</i></button>
          <button className="star" aria-pressed={panel === 'decide'} onClick={() => toggle('decide')}>최적 업체 찾기</button>
          <span className="sep" />
          <label className="pickr"><span className="sr">지역으로 이동</span><select value="" onChange={(e) => region(e.target.value === '전국' ? null : e.target.value)}><option value="" disabled hidden>지역 이동</option><option>전국</option>{meta.sido.filter((x) => counts.sido[x]).map((x) => <option key={x} value={x}>{x} ({counts.sido[x]})</option>)}</select></label>
          <button aria-pressed={panel === 'settings'} onClick={() => toggle('settings')}>지도 설정</button>
        </div>
        {picking && <div className="hint" role="status">{picking === 'dest' ? '지도에서 도착지를 누르세요' : '지도에서 반경의 중심을 누르세요'}<button onClick={() => setPicking(null)}>취소</button></div>}
        {!picking && n > 0 && panel !== 'filter' && !deciding && <button className="hint chipline" onClick={() => setF(EMPTY)}>필터 {n}개 적용 중 · {filtered.length}곳<b>해제</b></button>}

        {panel === 'filter' && <FilterPanel {...{ meta, f, set, setF, n, counts, total: filtered.length }} onClose={() => setPanel(null)} />}
        {panel === 'list' && <ListPanel all={db.facilities} {...{ listed, filtered, radius, inView, setInView, meta, selected, lcaIds, setF }} onPick={(x) => { select(x.id); locate(x); }} onClose={() => setPanel(null)} />}
        {panel === 'settings' && <SettingsPanel {...{ mode, setMode, basemap, setBasemap, radius, setRadius, picking, setPicking }} onClose={() => { setPanel(null); setPicking(null); }} />}
        {deciding && <div className={showResult && res ? 'tab-result' : 'tab-input'}>
          {hideL && res ? <button className="edge l" onClick={() => setHideL(false)}>조건 보기 ›</button>
            : <DecidePanel {...{ meta, f, set, counts, dest, setDest, picking, setPicking, o: opt, setO: setOpt, weights, setWeights, total: filtered.length, factors: db.factors, ran }} hasResult={!!res} onRun={() => { setRan(true); setShowResult(true); setHideR(false); }} onHide={() => setHideL(true)} onResult={() => setShowResult(true)} onClose={() => { setPanel(null); setPicking(null); }} />}
          {res && !current && (hideR ? <button className="edge r" onClick={() => setHideR(false)}>‹ 추천 {res.rows.length}곳</button>
            : <ResultPanel {...{ res, meta, pick: pickId, setPick, o: opt, weights, roadMode, setRoadMode: changeRoad }} roadState={{ busy: road.busy, error: roadMode && road.key === roadKey ? road.error : '', ready: roadReady }} setMaxKm={(v) => setOpt((x) => ({ ...x, maxKm: v }))} onDetail={(id) => go('map', id)} onCsv={decisionCsv} onHide={() => setHideR(true)} onInputs={() => setShowResult(false)} onClose={() => { setRan(false); setHideL(false); }} />)}
          {dest && !okDest && <div className="hint" role="status">도착지가 국내 범위를 벗어났습니다.</div>}
        </div>}
        {current && <Detail f={current} meta={meta} lca={db.lca.filter((r) => r.facility_id === current.id)} factors={db.factors} onClose={() => go('map')} onLca={openLca} onLocate={locate}
          onDest={(x) => { go('map'); setPanel('decide'); setHideL(false); setRan(false); setDest({ lat: x.lat, lng: x.lng, label: x.address, level: 'building' }); }}
          onRadius={(x) => { setRadius((r) => ({ ...r, center: { lat: x.lat, lng: x.lng }, label: x.name })); setPanel('settings'); mapRef.current?.easeTo({ center: [x.lng, x.lat], zoom: 8.6 }); }} />}
      </main>

      {view === 'list' && <ListView {...{ filtered, meta, f, set, counts, lcaIds, setF, n }} total={db.facilities.length} onOpen={(x) => { pendingRegion.current = x; go('map', x.id); }} />}
      {view === 'lca' && <LcaView {...{ db, edit: lcaEdit, setEdit: setLcaEdit, reload: reloadLca }} onFacility={(id) => { const x = db.facilities.find((y) => y.id === id); if (x) { pendingRegion.current = x; go('map', id); } }} />}
      {view === 'data' && <DataView {...{ db, reload: load }} onFacility={(id) => { const x = db.facilities.find((y) => y.id === id); if (x) { pendingRegion.current = x; go('map', id); } }} />}
    </div>
  );
}

function ListView({ filtered, total, meta, f, set, setF, n, counts, lcaIds, onOpen }) {
  const exportCsv = () => downloadCsv('폐플라스틱_재활용업체.csv',
    ['업체명', '시도', '시군구', '주소', '위도', '경도', '업종', '처리방법', '공정', '설비 원문', '설치동력(kW)', '플라스틱 품목', '전화번호', '허가일자', '관리기관', '기준일'],
    filtered.map((x) => [x.name, x.sido, x.sigungu, x.address, x.lat, x.lng, x.biz.join('+'), x.methods.map((m) => label(meta.methods, m)).join('+'), x.processes.map((p) => label(meta.processes, p)).join('+'), x.equipment, x.powerKw || '', x.plasticCodes.map((c) => `${meta.plasticCodes[c]}(${c})`).join('+'), x.tel, x.permit, x.org, x.dataDate]));
  return (
    <main className="page">
      <div className="phead"><div><h1>업체 목록</h1><p>설비 또는 처리 방법이 확인된 {total}곳 중 {filtered.length}곳</p></div><div className="btns">{n > 0 && <button onClick={() => setF(EMPTY)}>필터 초기화</button>}<button className="primary" onClick={exportCsv}>CSV 내려받기</button></div></div>
      <div className="inline-filters">
        <input className="field bigsearch" type="search" aria-label="기업 검색" placeholder="기업명, 주소, 설비 검색" value={f.q} onChange={(e) => set({ q: e.target.value })} />
        <Chips options={meta.methods.filter((m) => m.id !== 'recovery' || !f.hideMetal)} value={f.methods} counts={counts.methods} onChange={(v) => set({ methods: v })} meta={meta} />
        <Chips options={meta.processes} value={f.procs} counts={counts.procs} onChange={(v) => set({ procs: v })} />
        <Chips options={meta.sido.filter((s) => counts.sido[s] || f.sido.includes(s))} value={f.sido} counts={counts.sido} onChange={(v) => set({ sido: v })} />
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>업체</th><th>지역</th><th>처리 방법</th><th>공정</th><th className="num">설치동력</th><th className="num">위도</th><th className="num">경도</th><th>LCA</th></tr></thead>
          <tbody>{filtered.map((x) => (
            <tr key={x.id}>
              <td><button className="link strong" onClick={() => onOpen(x)}>{x.name}</button></td>
              <td>{x.sido} {x.sigungu}</td>
              <td className="nowrap"><Pin method={x.method} meta={meta} size={14} /> {label(meta.methods, x.method)}</td>
              <td>{x.processes.map((p) => label(meta.processes, p)).join(' → ')}</td>
              <td className="num">{x.powerKw ? `${x.powerKw} kW` : '–'}</td>
              <td className="num">{x.lat?.toFixed(5) ?? '–'}</td><td className="num">{x.lng?.toFixed(5) ?? '–'}</td>
              <td>{lcaIds.has(x.id) ? '등록' : '–'}</td>
            </tr>))}</tbody>
        </table>
        {!filtered.length && <p className="none">조건에 맞는 업체가 없습니다.</p>}
      </div>
    </main>
  );
}
