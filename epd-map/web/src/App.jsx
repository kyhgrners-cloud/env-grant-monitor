import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { activeCount, api, asset, STATIC, carbonCmp, countBy, distanceKm, downloadCsv, EMPTY, fmt, prepare, prepareUncert, PRECISION, productMatch, SCOPES, sig, sitesOf, uncertCount, uncertSites, unitText, ymd } from './lib.js';
import { DEFAULTS, evaluate, PRESETS, specKey } from './decide.js';
import MapView, { fitKorea, fitPoints, fitTo } from './MapView.jsx';
import { CertSeg, Chips, Detail, Pin, RegionPicker, Scope, UncertDetail, URing, UStatusChecks, Validity } from './parts.jsx';
import { DecidePanel, ResultPanel, SearchPanel, SettingsPanel } from './panels.jsx';
import StatsView from './Dashboard.jsx';
import GcmView from './GcmView.jsx';
import { prepareGcm } from './gcm.js';

const VIEWS = [['map', '지도'], ['list', '제품 목록'], ['stats', '인증 현황'], ['gcm', '컨설팅 실적']];
// 그리너스 컨설팅 자료는 내 PC 서버에만 있다(온라인판에는 메뉴도 없음)
const LOCAL = !STATIC && /^(localhost|127\.)/.test(location.hostname);
const readHash = () => { const [v, q] = location.hash.slice(1).split('?'); const [base, sub = ''] = v.split('/'); return { view: VIEWS.some((x) => x[0] === base) ? base : 'map', sub, id: new URLSearchParams(q).get('id') }; };
const EMPTY_DQ = { group: '', spec: [], unit: '' };
const ko = new Intl.Collator('ko');

export default function App() {
  const [db, setDb] = useState(null);
  const [error, setError] = useState('');
  const [udb, setUdb] = useState(null); // 미인증 공장 조사(처음 켤 때 읽는다)
  const [uerr, setUerr] = useState('');
  const [gdb, setGdb] = useState(null); // 그리너스 컨설팅 관리 자료(내 PC 전용)
  const [gerr, setGerr] = useState('');
  const [{ view, id: selected, sub }, setNav] = useState(readHash);
  const [f, setF] = useState(EMPTY);
  const [bounds, setBounds] = useState(null);
  const [inView, setInView] = useState(true);
  const [mode, setMode] = useState('cluster');
  const [basemap, setBasemap] = useState('light');
  const [radius, setRadius] = useState({ center: null, km: 30, label: '' });
  const [panel, setPanel] = useState(null);
  const [picking, setPicking] = useState(null);
  const [dest, setDestRaw] = useState(null);
  const [ran, setRan] = useState(false);
  const [hideL, setHideL] = useState(false);
  const [hideR, setHideR] = useState(false);
  const [opt, setOpt] = useState(DEFAULTS);
  const [w, setW] = useState(PRESETS.balanced.w);
  const [dq, setDq] = useState(EMPTY_DQ);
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
    try { setDb(prepare(await api('/data'))); setError(''); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const wantU = f.cert !== 'cert' || /^u/.test(selected || '');
  useEffect(() => {
    if (!db || !wantU || udb) return;
    let live = true;
    setUerr('');
    api('/uncert').then((r) => live && setUdb(prepareUncert(r, db)), (e) => live && setUerr(e.message));
    return () => { live = false; };
  }, [db, wantU, udb]);
  useEffect(() => {
    if (!db || !LOCAL || gdb) return;
    let live = true;
    api('/gcm').then((r) => live && setGdb(prepareGcm(r, db)), (e) => live && setGerr(e.message));
    return () => { live = false; };
  }, [db, gdb]);
  const uOn = f.cert !== 'cert' && !!udb;
  const certOn = f.cert !== 'uncert';
  useEffect(() => { const h = () => setNav(readHash()); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, []);
  const go = useCallback((v, id) => { location.hash = id ? `${v}?id=${id}` : v; }, []);

  const filtered = useMemo(() => (db && certOn ? db.products.filter(productMatch(f)) : []), [db, f, certOn]);
  // 필터 옆 건수: 인증 제품은 제품 수, 미인증 공장은 공장 수('함께 보기'는 둘을 더한 값)
  const counts = useMemo(() => {
    if (!db) return {};
    const c = (skip, get, uget) => {
      const m = certOn ? countBy(db.products.filter(productMatch(f, skip)), get) : {};
      if (uOn && uget) for (const [k, n] of Object.entries(uncertCount(udb.sites, f, skip, uget))) m[k] = (m[k] || 0) + n;
      return m;
    };
    return {
      scopes: certOn ? countBy(db.products.filter(productMatch(f, 'scopes')), (p) => p.scope) : {},
      families: c('families', (p) => p.family, (it) => it.family), groups: c('groups', (p) => p.group, (it) => it.gkeys),
      regions: c('regions', (p) => p.regions, (it, s) => s.regions), sido: c('sido', (p) => p.sido, (it, s) => s.sido),
      ustatus: uOn ? uncertCount(udb.sites, f, 'ustatus', (it) => it.status) : {},
    };
  }, [db, f, udb, uOn, certOn]);
  const sites = useMemo(() => sitesOf(filtered, f), [filtered, f]);
  const usites = useMemo(() => (uOn ? uncertSites(udb.sites, f) : []), [udb, uOn, f]);
  // 지도에 찍히지 않는 제품: 해외 공장, 좌표를 못 찾은 공장
  const mapStats = useMemo(() => {
    const r = { shown: 0, foreign: 0, noCoord: 0 };
    for (const p of filtered) { if (!p.siteList.length) r.foreign++; else if (!p.siteList.some((s) => s.lat)) r.noCoord++; else r.shown++; }
    return r;
  }, [filtered]);
  const onMap = useMemo(() => (radius.center ? sites.filter((x) => x.lat && distanceKm(radius.center, x) <= radius.km) : sites), [sites, radius]);
  const onMapU = useMemo(() => (radius.center ? usites.filter((x) => x.lat && distanceKm(radius.center, x) <= radius.km) : usites), [usites, radius]);
  const listed = useMemo(() => {
    let all = [...onMap, ...onMapU];
    if (radius.center) all = all.map((x) => ({ ...x, distance: distanceKm(radius.center, x) })).sort((a, b) => a.distance - b.distance);
    else all.sort((a, b) => ko.compare(a.company, b.company));
    const view = !radius.center && inView && bounds && !f.q && !f.area?.trim() ? all.filter((x) => x.lat && bounds.contains([x.lng, x.lat])) : all;
    return { all, view };
  }, [onMap, onMapU, radius, inView, bounds, f.q, f.area]);

  // ── 최적 공장 찾기 ──
  const deciding = panel === 'decide';
  const setDest = useCallback((p) => { setDestRaw(p); setPicking(null); setPick(null); setLine(null); }, []);
  const okDest = dest && dest.lat > 33 && dest.lat < 38.7 && dest.lng > 124.5 && dest.lng < 131;
  const cand = useMemo(() => {
    if (!db) return null;
    // 결정 도구는 자체 제품군 선택을 쓰므로 필터의 제품군·대분류 조건은 뺀다
    const base = db.products.filter(productMatch({ ...f, groups: [], families: [] })).filter((p) => p.carbon.cmp !== null && p.siteList.some((s) => s.lat));
    const groupCounts = countBy(base, (p) => p.group);
    const inGroup = base.filter((p) => p.group === dq.group);
    const sc = countBy(inGroup, specKey);
    const specs = Object.entries(sc).filter(([k]) => k).map(([key, n]) => ({ key, n, label: /^\d/.test(key) ? key : key })).sort((a, b) => (+a.key && +b.key ? +a.key - +b.key : a.key.localeCompare(b.key, 'ko')));
    const withSpec = inGroup.filter((p) => !dq.spec.length || dq.spec.includes(specKey(p)));
    const uc = countBy(withSpec, (p) => p.carbon.unit);
    const units = Object.entries(uc).map(([unit, n]) => ({ unit, n })).sort((a, b) => b.n - a.n);
    const unit = dq.unit && uc[dq.unit] ? dq.unit : units[0]?.unit || '';
    const final = withSpec.filter((p) => p.carbon.unit === unit);
    return { groupCounts, specs, units, unit, sites: sitesOf(final, f).filter((s) => s.lat), products: final.length };
  }, [db, f, dq]);
  // 도로거리는 직선거리보다 짧을 수 없으므로 최대 거리 안의 공장만 요청한다.
  const roadIds = useMemo(() => (okDest && cand ? cand.sites.filter((x) => distanceKm(dest, x) <= opt.maxKm).map((x) => x.id) : []), [cand, dest, okDest, opt.maxKm]);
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
  const res = useMemo(() => (deciding && ran && okDest && cand && dq.group ? evaluate({ sites: cand.sites, dest, road: roadReady ? road.data : null, o: opt, w }) : null), [deciding, ran, okDest, cand, dq.group, dest, roadReady, road.data, opt, w]);
  const pickId = res?.rows.some((r) => r.s.id === pick) ? pick : res?.rows[0]?.s.id ?? null;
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
    const top = res.rows.map((r, i) => ({ id: r.s.id, name: r.s.company, lat: r.s.mlat ?? r.s.lat, lng: r.s.mlng ?? r.s.lng, rank: i + 1 })).filter((t) => t.rank <= 5 || t.id === pickId);
    return { dest, top, pick: pickId, main: line };
  }, [res, dest, okDest, deciding, pickId, line]);
  const candidates = useMemo(() => (res ? res.rows.map((r) => ({ ...r.s, family: r.p.family })) : null), [res]);
  const padding = { top: 76, bottom: innerWidth <= 860 && (panel || selected) ? Math.round(innerHeight * 0.52) : 36, left: innerWidth <= 860 ? 30 : panel === 'decide' ? (hideL && res ? 60 : 284) : panel === 'search' ? 320 : panel ? 262 : 40, right: innerWidth <= 860 ? 30 : selected ? 330 : res && !hideR ? 316 : 64 };
  const padRef = useRef(padding); padRef.current = padding;
  useEffect(() => {
    if (!deciding || !okDest || res || dest.level === 'manual') return;
    const t = setTimeout(() => mapRef.current && fitPoints(mapRef.current, [dest], padRef.current), 60);
    return () => clearTimeout(t);
  }, [dest?.lat, dest?.lng, deciding]);
  useEffect(() => {
    if (!res?.rows.length || !mapRef.current) return;
    const t = setTimeout(() => mapRef.current && fitPoints(mapRef.current, [dest, ...res.rows.slice(0, 5).map((r) => r.s)], padRef.current), 60);
    return () => clearTimeout(t);
  }, [dest?.lat, dest?.lng, deciding, !!res?.rows.length, dq.group]);
  const changeRoad = (on) => { if (on) setRoad((r) => (r.error ? { key: '', data: null, busy: false, error: '' } : r)); setRoadMode(on); };
  const toggle = (k) => {
    const next = panel === k ? null : k;
    setPanel(next);
    setPicking(null);
    if (next === 'decide') { setShowResult(false); setHideL(false); if (selected) go('map'); if (!dq.group && f.groups.length === 1) setDq({ ...EMPTY_DQ, group: f.groups[0] }); }
  };
  const decisionCsv = () => downloadCsv('최적공장_선정결과.csv',
    ['순위', '기업명', '종합점수', '거리(km)', '소요시간(분)', `탄소발자국(kgCO2e/${cand.unit})`, '비교 제품', '영향범주', '인증번호', '유효기간 종료', '공장 주소', '위도', '경도', '좌표 정밀도'],
    [...res.rows.map((r, i) => [i + 1, r.s.company, r.score.toFixed(1), r.km.toFixed(2), r.min ?? '', r.carbon, r.p.product, r.p.scope, r.p.certNo, r.p.end, r.s.address, r.s.lat, r.s.lng, r.s.precision]),
      [], ['산정 조건'], ['현장', dest.query || dest.label], ['현장 좌표', `${dest.lat}, ${dest.lng}`], ['제품군', db.group[dq.group].label], ['규격', dq.spec.join('+') || '전체'], ['비교 단위', `kgCO2e/${cand.unit}`],
      ['영향범주', f.scopes.join('+') || '전체'], ['권역', f.regions.join('+') || '전체'], ['공장 지역', f.sido.join('+') || '전체'], ['직접 입력 지역', f.area?.trim() || '없음'], ['최대 거리(km)', opt.maxKm], ['거리 기준', roadReady ? 'OSRM 도로거리' : `직선거리 × ${opt.detour}`], ['중요도', `거리 ${w}% / 탄소 ${100 - w}%`], ['원자료', `${db.meta.file} (${db.meta.asOf} 기준)`]]);

  const set = (patch) => setF((o) => ({ ...o, ...patch }));
  const current = selected && (db?.siteMap.get(selected) || udb?.siteMap.get(selected));
  const region = useCallback(async (sido) => {
    const map = mapRef.current;
    if (!map) return;
    if (!sido) return fitKorea(map, padRef.current);
    const g = await fetch(asset('geo/sido.json')).then((r) => r.json());
    fitTo(map, g.features.filter((x) => x.properties.sido === sido), padRef.current);
  }, []);
  const locate = useCallback((x) => { if (x.lat) mapRef.current?.easeTo({ center: [x.lng, x.lat], zoom: Math.max(mapRef.current.getZoom(), 12), duration: 900, offset: innerWidth > 860 ? [-40, 0] : [0, -120] }); }, []);
  const select = useCallback((id) => { if (res) { setPick(id); setHideR(false); } else { go('map', id); if (innerWidth <= 860) setPanel(null); } }, [go, !!res]);
  const openSite = useCallback((id) => { const x = db?.siteMap.get(id) || udb?.siteMap.get(id); if (x) { pendingRegion.current = x; go('map', id); setDeepTick((n) => n + 1); } }, [db, udb, go]);
  // 목록 화면에서 공장을 고르면 지도가 열린 뒤 그 위치로 이동한다.
  useEffect(() => {
    if (view !== 'map' || !pendingRegion.current) return;
    const x = pendingRegion.current; pendingRegion.current = null;
    let tries = 0;
    const t = setInterval(() => {
      if (mapRef.current?.isStyleLoaded()) { mapRef.current.resize(); locate(x); clearInterval(t); } else if (++tries > 60) clearInterval(t);
    }, 150);
  }, [view, selected, locate, deepTick]);
  // 공장 주소(#map?id=…)로 바로 들어오면 그 위치를 보여준다.
  const deep = useRef(false);
  useEffect(() => {
    if (!db || deep.current) return;
    deep.current = true;
    const x = selected && db.siteMap.get(selected);
    if (x) { pendingRegion.current = x; setDeepTick((n) => n + 1); }
  }, [db]);
  // 미인증 공장 주소(#map?id=u…)로 들어오면 자료를 읽은 뒤 미인증 공장을 함께 보이게 하고 그 위치로 간다
  const deepU = useRef(false);
  useEffect(() => {
    if (!udb || deepU.current || !/^u/.test(selected || '')) return;
    deepU.current = true;
    const x = udb.siteMap.get(selected);
    if (x) { if (f.cert === 'cert') setF((o) => ({ ...o, cert: 'both' })); pendingRegion.current = x; setDeepTick((n) => n + 1); }
  }, [udb]);
  useEffect(() => { if (view === 'map') setTimeout(() => mapRef.current?.resize(), 0); }, [view]);
  // 반경을 정하거나 바꾸면 원이 화면에 들어오게 맞춘다
  useEffect(() => {
    if (!radius.center || !mapRef.current) return;
    const t = setTimeout(() => { const d = radius.km / 111, k = Math.cos((radius.center.lat * Math.PI) / 180); mapRef.current?.fitBounds([[radius.center.lng - d / k, radius.center.lat - d], [radius.center.lng + d / k, radius.center.lat + d]], { padding: padRef.current, duration: 600 }); }, 350);
    return () => clearTimeout(t);
  }, [radius.center?.lat, radius.center?.lng, radius.km]);
  // 지역을 직접 입력하면 맞는 공장들이 화면에 들어오게 지도를 옮긴다(입력이 멈춘 뒤)
  useEffect(() => {
    if (!f.area?.trim() || view !== 'map' || radius.center) return;
    const t = setTimeout(() => { const pts = [...sites, ...usites].filter((s) => s.lat); if (pts.length && mapRef.current) fitPoints(mapRef.current, pts, padRef.current); }, 700);
    return () => clearTimeout(t);
  }, [f.area]);
  // 머리글 검색: 지도 화면이면 목록 패널을 열어 결과를 보여준다
  const onSearch = (q) => {
    set({ q });
    if (view === 'stats' || view === 'gcm') go('list');
    if (view === 'map' && q.trim() && panel !== 'search' && panel !== 'decide') setPanel('search');
  };

  if (error && !db) return <div className="center"><h1>데이터를 불러오지 못했습니다</h1><p>{error}</p><button className="primary" onClick={load}>다시 시도</button></div>;
  if (!db) return <div className="center splash"><img src={asset('img/icon.svg')} alt="" width="56" height="56" /><p>인증 제품 데이터를 불러오는 중입니다</p></div>;
  const n = activeCount(f);
  const visibleAt = current && !current.uncert ? current.products.filter(productMatch(f)) : null;

  return (
    <div className="app">
      <header className="top">
        <a className="brand" href="#map"><img src={asset('img/icon.svg')} alt="" width="24" height="24" />건설자재 EPD 지도</a>
        <nav aria-label="주요 화면">{VIEWS.filter(([k]) => k !== 'gcm' || LOCAL).map(([k, l]) => <a key={k} href={`#${k}`} aria-current={view === k ? 'page' : undefined}>{l}</a>)}</nav>
        {!STATIC && !/^(localhost|127\.)/.test(location.hostname) && <a className="logout" href="/logout">로그아웃</a>}
        <label className="search"><span className="sr">검색</span><input type="search" placeholder="기업명, 제품군, 제품명 검색" value={f.q} onChange={(e) => onSearch(e.target.value)} /></label>
      </header>

      <main className="map-area" hidden={view !== 'map'}>
        {seen.current && <MapView {...{ list: candidates || (deciding && dq.group && cand ? cand.sites : onMap), ulist: deciding ? [] : onMapU, families: db.families, selected: plan ? pickId : selected, basemap, radius: deciding ? { ...radius, center: null } : radius, setRadius, mapRef, picking, setPicking, plan, setDest, padding }} mode={deciding ? 'points' : mode} onSelect={select} onBounds={setBounds} onRegion={region} />}

        <div className="toolbar" role="toolbar" aria-label="지도 도구">
          <button className="qbtn" aria-pressed={panel === 'search'} onClick={() => toggle('search')}>조회{n > 0 && <em>{n}</em>}<i>{fmt(onMap.length + onMapU.length, 0)}곳</i></button>
          <button className="star" aria-pressed={panel === 'decide'} onClick={() => toggle('decide')}>최적 공장 찾기</button>
          <span className="sep" />
          <label className="pickr"><span className="sr">지역으로 이동</span><select value="" onChange={(e) => region(e.target.value === '전국' ? null : e.target.value)}><option value="" disabled hidden>지역 이동</option><option>전국</option>{db.sido.filter((x) => counts.sido[x]).map((x) => <option key={x} value={x}>{x} ({counts.sido[x]})</option>)}</select></label>
          <button aria-pressed={panel === 'settings'} onClick={() => toggle('settings')}>지도 설정</button>
        </div>
        {picking && <div className="hint" role="status">{picking === 'dest' ? '지도에서 현장 위치를 누르세요' : '지도에서 반경의 중심을 누르세요'}<button onClick={() => setPicking(null)}>취소</button></div>}
        {!picking && n > 0 && panel !== 'search' && !deciding && <button className="hint chipline" onClick={() => setF(EMPTY)}>조회 조건 {n}개 적용 중 · {certOn && `제품 ${fmt(filtered.length, 0)}종 · 공장 ${fmt(sites.length, 0)}곳`}{certOn && f.cert !== 'cert' && ' · '}{f.cert !== 'cert' && (udb ? `미인증 공장 ${fmt(usites.length, 0)}곳` : '미인증 공장 불러오는 중')}<b>해제</b></button>}
        {!panel && !current && <Legend db={db} stats={mapStats} sites={onMap.filter((x) => x.lat).length} expired={f.validOnly && certOn ? db.products.filter((p) => p.expired).length : 0} cert={f.cert} usites={uOn ? onMapU : null} />}

        {panel === 'search' && <SearchPanel {...{ db, udb, uerr, f, set, setF, n, counts, listed, radius, setRadius, picking, setPicking, inView, setInView, selected }} total={filtered.length} onMapCount={onMap.length} uCount={onMapU.length} onPick={(x) => { select(x.id); locate(x); }} onClose={() => { setPanel(null); setPicking(null); }} />}
        {panel === 'settings' && <SettingsPanel {...{ mode, setMode, basemap, setBasemap, radius, setRadius, picking, setPicking }} onClose={() => { setPanel(null); setPicking(null); }} />}
        {deciding && <div className={showResult && res ? 'tab-result' : 'tab-input'}>
          {hideL && res ? <button className="edge l" onClick={() => setHideL(false)}>조건 보기 ›</button>
            : <DecidePanel {...{ db, f, set, counts, dest, setDest, picking, setPicking, dq, setDq: (v) => { setDq(v); setPick(null); }, cand, o: opt, setO: setOpt, w, setW, ran }} hasResult={!!res} onRun={() => { setRan(true); setShowResult(true); setHideR(false); }} onHide={() => setHideL(true)} onResult={() => setShowResult(true)} onClose={() => { setPanel(null); setPicking(null); }} />}
          {res && !current && (hideR ? <button className="edge r" onClick={() => setHideR(false)}>‹ 추천 {res.rows.length}곳</button>
            : <ResultPanel {...{ res, db, dq, pick: pickId, setPick, o: opt, w, roadMode, setRoadMode: changeRoad }} unit={cand.unit} roadState={{ busy: road.busy, error: roadMode && road.key === roadKey ? road.error : '', ready: roadReady }} setMaxKm={(v) => setOpt((x) => ({ ...x, maxKm: v }))} onDetail={(id) => go('map', id)} onCsv={decisionCsv} onHide={() => setHideR(true)} onInputs={() => setShowResult(false)} onClose={() => { setRan(false); setHideL(false); }} />)}
          {dest && !okDest && <div className="hint" role="status">현장 위치가 국내 범위를 벗어났습니다.</div>}
        </div>}
        {current && (current.uncert
          ? <UncertDetail key={current.id} s={current} db={db} udb={udb} onClose={() => go('map')} onLocate={locate} onSite={(id) => { go('map', id); const x = db.siteMap.get(id); if (x) locate(x); }}
            onRadius={(x) => { setRadius((r) => ({ ...r, center: { lat: x.lat, lng: x.lng }, label: x.company })); setPanel('search'); go('map'); }} />
          : <Detail key={current.id} s={current} db={db} gcm={gdb?.byProduct} visible={visibleAt} onClose={() => go('map')} onLocate={locate} onSite={(id) => { go('map', id); const x = db.siteMap.get(id); if (x) locate(x); }}
            onRadius={(x) => { setRadius((r) => ({ ...r, center: { lat: x.lat, lng: x.lng }, label: x.company })); setPanel('search'); go('map'); }} />)}
      </main>

      {view === 'list' && <ListView {...{ db, udb, uerr, usites, filtered, f, set, setF, counts, n }} onOpen={openSite} />}
      {view === 'gcm' && <GcmView db={db} g={gdb} gerr={gerr} sub={sub} onOpen={(patch) => { setF({ ...EMPTY, ...patch }); go('map'); setPanel('search'); setInView(false); }} />}
      {view === 'stats' && <StatsView db={db} g={gdb} sub={sub} go={(h) => { location.hash = h; }} onOpen={(patch) => { setF({ ...EMPTY, ...patch }); go('map'); setPanel('search'); setInView(false); }} onList={(patch) => { setF({ ...EMPTY, ...patch }); go('list'); }} />}
    </div>
  );
}

function Legend({ db, stats, sites, expired, cert, usites }) {
  const out = cert === 'uncert' ? [] : [stats.foreign && `해외 공장 ${stats.foreign}종`, stats.noCoord && `좌표 없음 ${stats.noCoord}종`, expired && `유효기간 지남 ${expired}종(필터)`].filter(Boolean);
  const uShown = usites ? usites.filter((x) => x.lat).length : 0, uNo = usites ? usites.length - uShown : 0;
  if (usites && uNo) out.push(`미인증 좌표 없음 ${fmt(uNo, 0)}곳`);
  return (
    <div className="legend" aria-label="범례">
      <p className="lsum">{cert !== 'uncert' && <>인증 공장 <b>{fmt(sites, 0)}</b>곳 · 제품 <b>{fmt(stats.shown, 0)}</b>종</>}{cert === 'both' && usites && ' · '}{usites && <>미인증 공장 <b>{fmt(uShown, 0)}</b>곳</>} 표시{out.length > 0 && <span> · 지도에 없음: {out.join(', ')}</span>}</p>
      {cert !== 'uncert' && db.families.map((x) => <span key={x.id}><Pin family={x} size={12} />{x.label}</span>)}
      {usites && <>
        {cert === 'uncert' && db.families.map((x) => <span key={x.id}><URing family={x} />{x.label}</span>)}
        {cert === 'both' && <span><URing family={{ color: '#62786e', label: '미인증 공장' }} />미인증 공장(빈 원, 테두리 색은 제품군 분류)</span>}
        <span><i className="ucl" aria-hidden="true" />미인증 공장 묶음</span>
      </>}
    </div>
  );
}

const makeSorts = (gi) => ({
  company: (a, b) => a.company.localeCompare(b.company, 'ko'),
  group: (a, b) => gi[a.group] - gi[b.group] || (a.spec?.strength || 0) - (b.spec?.strength || 0) || a.company.localeCompare(b.company, 'ko'),
  carbon: (a, b) => gi[a.group] - gi[b.group] || a.carbon.unit.localeCompare(b.carbon.unit) || (a.carbon.cmp ?? 1e12) - (b.carbon.cmp ?? 1e12),
  end: (a, b) => (a.end || '').localeCompare(b.end || ''),
  sido: (a, b) => (a.sido[0] || '').localeCompare(b.sido[0] || '', 'ko') || a.company.localeCompare(b.company, 'ko'),
});

function ListView({ db, udb, uerr, usites, filtered, f, set, setF, n, counts, onOpen }) {
  const certOn = f.cert !== 'uncert', uOn = f.cert !== 'cert';
  const groups = uOn ? [...db.groups, ...db.ubgroups] : db.groups;
  const [sort, setSort] = useState('group');
  const [limit, setLimit] = useState(300);
  useEffect(() => setLimit(300), [f, sort]);
  const sorts = useMemo(() => makeSorts(Object.fromEntries(db.groups.map((g, i) => [g.id, i]))), [db]);
  const rows = useMemo(() => [...filtered].sort(sorts[sort]), [filtered, sort, sorts]);
  const exportCsv = () => downloadCsv('환경성적표지_건설자재.csv',
    ['기업명', '영향범주', '인증구분', '인증번호', '제품군 분류', '제품군 상세', '규격', '인증제품명', '공장주소', '권역', '시도', '유효기간 시작', '유효기간 종료', '상태', ...db.impacts.map((x) => `${x.label} 총량`), ...db.impacts.map((x) => `${x.label} 단위`), '탄소발자국 비교값', '비교 단위', '위도', '경도', '좌표 정밀도'],
    rows.map((p) => {
      const imp = Object.fromEntries([{ id: 'carbon', total: p.carbon.total, unit: p.carbon.raw }, ...p.others].map((o) => [o.id, o]));
      const s = p.siteList[0];
      return [p.company, p.scope, p.certType, p.certNo, db.family[p.family].label, p.groupLabel, p.spec?.label || '', p.product, p.addresses.join(' / ') || (p.foreign ? '해외' : ''), p.regions.join('+'), p.sido.join('+'), p.start, p.end, p.expired ? '만료' : p.soon ? '만료 임박' : '유효', ...db.impacts.map((x) => imp[x.id]?.total ?? ''), ...db.impacts.map((x) => imp[x.id]?.unit ?? ''), p.carbon.cmp ?? '', `kgCO2e/${p.carbon.unit}`, s?.lat ?? '', s?.lng ?? '', s?.precision ?? ''];
    }));
  const th = (k, l, cls = '') => <th className={cls}><button className={`sort ${sort === k ? 'on' : ''}`} onClick={() => setSort(k)}>{l}{sort === k && ' ↓'}</button></th>;
  return (
    <main className="page">
      <div className="phead"><div><h1>제품 목록</h1><p>{certOn && `환경성적표지 인증 건설자재 ${fmt(db.products.length, 0)}종 중 ${fmt(filtered.length, 0)}종`}{certOn && uOn && ' · '}{uOn && (udb ? `미인증 공장 ${fmt(usites.length, 0)}곳` : '미인증 공장 불러오는 중')} · {db.meta.asOf ? `${ymd(db.meta.asOf)} 기준` : ''}</p></div><div className="btns">{n > 0 && <button onClick={() => setF(EMPTY)}>필터 초기화</button>}{certOn && <button className="primary" onClick={exportCsv}>CSV 내려받기</button>}</div></div>
      <div className="inline-filters">
        <input className="field bigsearch" type="search" aria-label="제품 검색" placeholder={uOn ? '기업명, 제품군, 제품명, 주소' : '기업명, 제품군, 제품명, 인증번호, 주소'} value={f.q} onChange={(e) => set({ q: e.target.value })} />
        <div className="frow"><span>인증 여부</span><CertSeg f={f} set={set} db={db} /></div>
        {uOn && udb && <div className="frow"><span>미인증 상태</span><UStatusChecks f={f} set={set} db={db} counts={counts} /></div>}
        {certOn && <div className="frow"><span>영향범주</span><Chips options={SCOPES} value={f.scopes} counts={counts.scopes} onChange={(v) => set({ scopes: v })} /></div>}
        <div className="frow"><span>제품군 분류</span><Chips options={db.families} value={f.families} counts={counts.families} onChange={(v) => set({ families: v })} /></div>
        <div className="frow"><span>제품군 상세</span><Chips options={groups.filter((g) => (counts.groups[g.id] || f.groups.includes(g.id)) && (!f.families.length || f.families.includes(g.family)))} value={f.groups} counts={counts.groups} onChange={(v) => set({ groups: v })} db={db} /></div>
        <RegionPicker f={f} set={set} counts={counts} sido={[...db.sido, '해외']} sites={uOn && udb ? [...db.sites, ...udb.sites] : db.sites} rows />
        {certOn && <div className="frow"><span>유효기간</span><label className="check"><input type="checkbox" checked={f.validOnly} onChange={(e) => set({ validOnly: e.target.checked })} />지난 인증 숨기기</label><label className="check"><input type="checkbox" checked={f.soonOnly} onChange={(e) => set({ soonOnly: e.target.checked })} />90일 안에 만료</label></div>}
      </div>
      {uOn && <UncertTable db={db} udb={udb} uerr={uerr} usites={usites} onOpen={onOpen} />}
      {certOn && <div className="table-wrap">
        <table className="plist">
          <thead><tr>{th('company', '기업')}<th>영향범주</th>{th('group', '제품군 상세')}<th>인증 제품명</th>{th('sido', '지역')}{th('carbon', '탄소발자국 (제품군별 낮은 순)', 'num')}{th('end', '유효기간', 'num')}<th>인증번호</th></tr></thead>
          <tbody>{rows.slice(0, limit).map((p) => (
            <tr key={p.id} className={p.expired ? 'expired' : ''}>
              <td>{p.siteList.length ? <button className="link strong" onClick={() => onOpen(p.siteList[0].id)}>{p.company}</button> : <b className="strong">{p.company}</b>}</td>
              <td><Scope p={p} /></td>
              <td className="nowrap"><Pin family={db.family[p.family]} size={12} /> {p.groupLabel}{p.spec?.label && <span className="dim"> · {p.spec.label}</span>}</td>
              <td className="pname">{p.product}</td>
              <td className="nowrap">{p.siteList.length ? `${p.siteList[0].sido} ${p.siteList[0].sigungu}${p.siteList.length > 1 ? ` 외 ${p.siteList.length - 1}` : ''}` : p.sido[0]}</td>
              <td className="num"><b>{p.carbon.cmp === null ? '–' : sig(p.carbon.cmp)}</b> <span className="dim">kgCO₂e/{unitText(p.carbon.unit)}</span></td>
              <td className="num">{ymd(p.end)} <Validity p={p} /></td>
              <td className="nowrap dim">{p.certNo}</td>
            </tr>))}</tbody>
        </table>
        {!rows.length && <p className="none">조건에 맞는 제품이 없습니다.</p>}
        {rows.length > limit && <div className="more"><button onClick={() => setLimit(limit + 500)}>{fmt(rows.length - limit, 0)}종 더 보기</button></div>}
      </div>}
      <p className="note">탄소발자국 비교값은 kg 단위를 톤으로, 포장 단위(40kg 등)를 제품명의 무게로 1톤 기준으로 바꾼 값입니다. 다른 영향범주(자원·물발자국 등)는 공장 상세와 CSV에 있습니다.</p>
    </main>
  );
}

const U_SORTS = {
  company: (a, b) => ko.compare(a.company, b.company),
  group: (a, b) => ko.compare(a.match[0].label, b.match[0].label) || ko.compare(a.company, b.company),
  sido: (a, b) => ko.compare(a.sido || '', b.sido || '') || ko.compare(a.sigungu || '', b.sigungu || '') || ko.compare(a.company, b.company),
};
/** 제품 목록 화면의 미인증 공장 표(조사 자료) */
function UncertTable({ db, udb, uerr, usites, onOpen }) {
  const [sort, setSort] = useState('group');
  const [limit, setLimit] = useState(300);
  useEffect(() => setLimit(300), [usites, sort]);
  const rows = useMemo(() => [...usites].sort(U_SORTS[sort]), [usites, sort]);
  if (!udb) return <div className="table-wrap"><p className="none">{uerr || '미인증 공장 자료를 불러오는 중입니다.'}</p></div>;
  const csv = () => downloadCsv('미인증_건설자재_공장.csv',
    ['기업명', '제품군', '상태', '생산품(신고 원문)', '시도', '시군구', '공장주소(등록공장)', '산업단지', '위도', '경도', '좌표 정밀도', '예상 오차(m)', '대표전화', '팩스', '이메일', '홈페이지', '연락처 출처', '협회 회원 목록', '다른 제품 EPD 보유', '비고'],
    rows.flatMap((s) => s.match.map((it) => [s.company, it.label, it.statusLabel, it.product, s.sido, s.sigungu, s.address, s.complex, s.lat ?? '', s.lng ?? '', PRECISION[s.precision]?.label || '', s.errorM ?? '', s.phone, s.fax, s.email, s.web, s.contactSrc, s.assoc, s.otherEpd, it.note])));
  const th = (k, l) => <th><button className={`sort ${sort === k ? 'on' : ''}`} onClick={() => setSort(k)}>{l}{sort === k && ' ↓'}</button></th>;
  return (
    <section className="usec">
      <div className="uhead"><h2>미인증 공장 {fmt(rows.length, 0)}곳</h2><span className="dim">환경성적표지 인증 목록에 없는 공장(조사 자료). 지도에는 빈 원으로 표시합니다.</span><button onClick={csv}>미인증 공장 CSV</button></div>
      <div className="table-wrap">
        <table className="plist ulist">
          <thead><tr>{th('company', '기업')}<th>상태</th>{th('group', '제품군')}<th>생산품 (등록공장 신고)</th>{th('sido', '지역')}<th>대표전화</th><th>위치</th></tr></thead>
          <tbody>{rows.slice(0, limit).map((s) => (
            <tr key={s.id}>
              <td><button className="link strong" onClick={() => onOpen(s.id)}>{s.company}</button></td>
              <td className="nowrap">{[...new Set(s.match.map((it) => it.statusLabel))].join(', ')}</td>
              <td className="nowrap"><URing family={db.family[s.family]} /> {s.match.map((it) => it.label).join(', ')}</td>
              <td className="pname">{s.match.map((it) => it.product).filter(Boolean).join(' / ')}</td>
              <td className="nowrap">{s.sido} {s.sigungu}</td>
              <td className="nowrap">{s.phone || <span className="dim">–</span>}</td>
              <td className="nowrap dim">{PRECISION[s.precision]?.short || ''}</td>
            </tr>))}</tbody>
        </table>
        {!rows.length && <p className="none">조건에 맞는 미인증 공장이 없습니다.</p>}
        {rows.length > limit && <div className="more"><button onClick={() => setLimit(limit + 500)}>{fmt(rows.length - limit, 0)}곳 더 보기</button></div>}
      </div>
    </section>
  );
}

export { carbonCmp };
