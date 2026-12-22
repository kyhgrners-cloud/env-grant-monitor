import { useEffect, useState } from 'react';
import { api, carbonCmp, EMPTY, fmt, REGIONS, SCOPES, sig, unitText, ymd } from './lib.js';
import { PRESETS } from './decide.js';
import { CertSeg, Chips, label, Pin, RegionPicker, Scope, SiteRow, UncertRow, unitLabel, UStatusChecks } from './parts.jsx';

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

/** 영향범주: 전체 / 환경성적표지 / 저탄소제품 체크. 둘 다 고르거나 아무것도 안 고르면 전체 */
function ScopeChecks({ f, set, counts }) {
  const pick = (id, on) => { const next = on ? [...f.scopes, id] : f.scopes.filter((v) => v !== id); set({ scopes: next.length === SCOPES.length ? [] : next }); };
  const total = SCOPES.reduce((a, s) => a + (counts.scopes[s.id] || 0), 0);
  return (
    <div className="scopechk" role="group" aria-label="영향범주">
      <label className="check"><input type="checkbox" checked={!f.scopes.length} onChange={() => set({ scopes: [] })} />전체 <i>{fmt(total, 0)}</i></label>
      {SCOPES.map((s) => <label key={s.id} className="check" title={s.id === '저탄소제품' ? '환경성적표지 인증 후 탄소 감축을 추가로 인정받은 제품' : '7대 환경영향을 공개한 환경성적표지 인증 제품'}><input type="checkbox" checked={f.scopes.includes(s.id)} onChange={(ev) => pick(s.id, ev.target.checked)} />{s.label} <i>{fmt(counts.scopes[s.id] || 0, 0)}</i></label>)}
    </div>
  );
}

/**
 * 조회: 위에서부터 제품군 분류 → 제품군 상세 → 영향범주 → 권역·지역 → 유효기간, 그 아래에 조건에 맞는 기업 목록.
 * (예전의 '필터'와 '목록'을 합친 것)
 */
export function SearchPanel({ db, udb, uerr, f, set, setF, n, counts, total, listed, onMapCount, uCount, radius, setRadius, picking, setPicking, inView, setInView, selected, onPick, onClose }) {
  const [term, setTerm] = useState('');
  const toggle = (k, id) => set({ [k]: f[k].includes(id) ? f[k].filter((v) => v !== id) : [...f[k], id] });
  const extra = [!f.validOnly && '만료 포함', f.soonOnly && '만료 임박', !f.roughOk && '위치 정확'].filter(Boolean);
  const t = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const match = (x) => t.every((k) => x.text.includes(k) || x.match.some((p) => p.text?.includes(k)));
  const q = f.q.trim(), ar = f.area?.trim();
  const rows = t.length ? listed.all.filter(match) : listed.view;
  const scope = t.length || q ? '검색된 기업' : radius.center ? `반경 ${radius.km}km 안 기업` : ar ? `'${ar}' 기업` : inView ? '화면 안 기업' : '전체 기업';
  const fams = f.families.length ? db.families.filter((x) => f.families.includes(x.id)) : db.families;
  const certOn = f.cert !== 'uncert', uOn = f.cert !== 'cert';
  const groups = uOn ? [...db.groups, ...db.ubgroups] : db.groups;
  const sum = [certOn && `제품 ${fmt(total, 0)}종 · 기업 ${fmt(onMapCount, 0)}곳`, uOn && `미인증 ${udb ? fmt(uCount, 0) : '…'}곳`].filter(Boolean).join(' · ');
  return (
    <Panel title="조회" onClose={onClose} className="searchp" action={<><span className="psum">{sum}</span>{n > 0 && <button className="link" onClick={() => setF(EMPTY)}>초기화</button>}</>}>
      <div className="conds2">
        <h3 className="ch">인증 여부</h3>
        <CertSeg f={f} set={set} db={db} full />
        {uOn && (udb ? <div className="ustat">
          <UStatusChecks f={f} set={set} db={db} counts={counts} />
          <p className="note">미인증 공장은 지도에 <b>빈 원</b>으로 표시합니다. 등록공장 생산품 문구로 찾은 조사 결과라 실제 생산·가동 여부는 확인이 필요합니다.</p>
        </div> : <p className="note">{uerr || '미인증 공장 자료를 불러오는 중입니다…'}</p>)}
        <h3 className="ch">제품군 분류</h3>
        <ul className="famgrid">{db.families.map((m) => {
          const c = counts.families[m.id] || 0, on = f.families.includes(m.id);
          return <li key={m.id}><button aria-pressed={on} disabled={!c && !on} onClick={() => set({ families: on ? f.families.filter((v) => v !== m.id) : [...f.families, m.id], groups: on ? f.groups.filter((g) => db.group[g]?.family !== m.id) : f.groups })} title={m.label}><Pin family={m} size={22} /><span>{m.short || m.label}</span><i>{fmt(c, 0)}</i></button></li>;
        })}</ul>
        <Acc title="제품군 상세" summary={names(groups, f.groups)} open={f.groups.length > 0 || f.families.length > 0}>
          {fams.map((fam) => {
            const gs = groups.filter((g) => g.family === fam.id && (counts.groups[g.id] || f.groups.includes(g.id)));
            return gs.length > 0 && <div key={fam.id} className="ggroup"><h4><Pin family={fam} size={13} />{fam.label}</h4><Chips options={gs} value={f.groups} counts={counts.groups} onChange={(v) => set({ groups: v })} /></div>;
          })}
        </Acc>
        {certOn && <><h3 className="ch">영향범주{uOn && <span className="dim"> 인증 제품에만 적용</span>}</h3>
        <ScopeChecks f={f} set={set} counts={counts} /></>}
        <Acc title="권역 · 지역" summary={[f.regions.join('+'), f.sido.join('+'), f.area?.trim()].filter(Boolean).join(' / ') || '전체'} open={f.regions.length > 0 || f.sido.length > 0 || !!f.area?.trim()}><RegionPicker f={f} set={set} counts={counts} sido={db.sido} sites={uOn && udb ? [...db.sites, ...udb.sites] : db.sites} /></Acc>
        <Acc title="유효기간·위치" summary={extra.join(', ') || '기본'}>
          <label className="check"><input type="checkbox" checked={f.validOnly} onChange={(ev) => set({ validOnly: ev.target.checked })} />유효기간이 지난 인증 숨기기</label>
          <label className="check"><input type="checkbox" checked={f.soonOnly} onChange={(ev) => set({ soonOnly: ev.target.checked })} />90일 안에 만료되는 인증만</label>
          <label className="check"><input type="checkbox" checked={!f.roughOk} onChange={(ev) => set({ roughOk: !ev.target.checked })} />위치가 시·군·구 단위로만 확인된 공장 숨기기</label>
          <p className="note">유효기간은 오늘 날짜 기준입니다. 원자료는 {ymd(db.meta.asOf)} 기준 유효 인증 목록입니다.{uOn && ' 유효기간 조건은 인증 제품에만 적용됩니다.'}</p>
        </Acc>
      </div>

      <div className="listhead">
        <b>{scope} {fmt(rows.length, 0)}곳</b>
        {!radius.center && !t.length && !q && !ar && <label className="check"><input type="checkbox" checked={inView} onChange={(ev) => setInView(ev.target.checked)} />화면 안 기업</label>}
      </div>
      <label className="psearch"><span className="sr">목록 안에서 찾기</span><input type="search" className="field" placeholder="목록 안에서 기업명·제품명·주소 찾기" value={term} onChange={(ev) => setTerm(ev.target.value)} /></label>
      {q && <p className="note pad">검색어 “{q}”에 맞는 기업 {onMapCount}곳 <button className="link" onClick={() => setF((o) => ({ ...o, q: '' }))}>검색 해제</button></p>}
      <div className="siterows">
        {rows.length === 0 && <p className="none">{t.length || q ? '일치하는 기업이 없습니다.' : listed.all.length ? '이 화면에는 기업이 없습니다. 지도를 축소하거나 "화면 안 기업"을 끄세요.' : '조건에 맞는 기업이 없습니다. 조회 조건을 줄여 보세요.'}</p>}
        {rows.slice(0, 300).map((x) => x.uncert
          ? <UncertRow key={x.id} s={x} db={db} selected={x.id === selected} distance={x.distance} onSelect={() => onPick(x)} />
          : <SiteRow key={x.id} s={x} db={db} selected={x.id === selected} distance={x.distance} onSelect={() => onPick(x)} />)}
        {rows.length > 300 && <p className="note pad">300곳까지 표시했습니다. 조건을 좁혀 보세요.</p>}
      </div>
      <div className="radbar">
        {radius.center ? <>
          <label className="slider"><span>{radius.label} 반경<b>{radius.km} km</b></span>
            <span className="kmrow"><button aria-label="반경 줄이기" onClick={() => setRadius((r) => ({ ...r, km: Math.max(1, r.km - (r.km > 10 ? 5 : 1)) }))}>−</button><input type="range" min="1" max="150" step="1" value={radius.km} onChange={(ev) => setRadius((r) => ({ ...r, km: +ev.target.value }))} aria-label="반경" /><button aria-label="반경 늘리기" onClick={() => setRadius((r) => ({ ...r, km: Math.min(150, r.km + (r.km >= 10 ? 5 : 1)) }))}>＋</button></span></label>
          <div className="btns"><button onClick={() => setPicking(picking === 'radius' ? null : 'radius')} aria-pressed={picking === 'radius'}>{picking === 'radius' ? '지도를 누르세요' : '중심 다시 찍기'}</button><button onClick={() => { setRadius((r) => ({ ...r, center: null })); setPicking(null); }}>반경 해제</button></div>
        </> : <button className="wide addrad" aria-pressed={picking === 'radius'} onClick={() => setPicking(picking === 'radius' ? null : 'radius')}>{picking === 'radius' ? '지도에서 중심을 누르세요 (취소)' : '＋ 점 찍고 반경 안 기업 보기'}</button>}
      </div>
    </Panel>
  );
}

export function SettingsPanel({ mode, setMode, basemap, setBasemap, radius, setRadius, picking, setPicking, onClose }) {
  return (
    <Panel title="지도 설정" onClose={onClose} className="auto">
      <h3>공장 표시</h3>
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
        <input className="field" type="text" autoComplete="off" aria-label="현장 도로명주소" placeholder="현장 도로명주소 입력" value={q} onChange={(ev) => { setQ(ev.target.value); setTyping(true); setMsg(''); if (ev.target.value.trim().length < 2) setList(null); }} />
        <button className="primary" disabled={busy || !q.trim()}>{busy ? '찾는 중' : '검색'}</button>
      </form>
      {list?.length > 0 && <ul className="sugs" aria-label="주소 후보">{list.map((x, i) => <li key={i}><button onClick={() => choose(x)}>{x.label}<span>{x.level === 'building' ? x.source : LEVEL[x.level](x)}</span></button></li>)}</ul>}
      {msg && <p className="note" role="status">{msg}</p>}
      {dest && <div className="destbox"><b>{dest.query || dest.label}</b><span>{LEVEL[dest.level]?.(dest)}</span><span className="ll">위도 {dest.lat.toFixed(5)} · 경도 {dest.lng.toFixed(5)}</span></div>}
      <button className="link" onClick={() => setPicking(picking === 'dest' ? null : 'dest')}>{picking === 'dest' ? '지도를 누르세요' : '지도에서 직접 찍기'}</button>
    </div>
  );
}

const wText = (w) => (w === 100 ? '거리만' : w === 0 ? '탄소만' : `거리 ${w}% · 탄소 ${100 - w}%`);

export function DecidePanel({ db, f, set, counts, dest, setDest, picking, setPicking, dq, setDq, cand, o, setO, w, setW, ran, onRun, onHide, onClose, onResult, hasResult }) {
  const num = (k) => ({ type: 'number', step: 'any', min: 0, value: o[k], onChange: (ev) => setO({ ...o, [k]: ev.target.value === '' ? 0 : Math.max(0, +ev.target.value) }) });
  const preset = Object.entries(PRESETS).find(([, x]) => x.w === w)?.[0];
  const others = [f.q && `검색어 "${f.q}"`, (f.groups.length || f.families.length) && '제품군 필터(여기서는 무시됨)', f.soonOnly && '만료 임박만', !f.roughOk && '위치 정확한 곳만'].filter(Boolean);
  const g = dq.group && db.group[dq.group];
  return (
    <Panel title="최적 공장 찾기" onClose={onClose} onHide={hasResult ? onHide : undefined} wide className="decide-in">
      <h3><b className="step">1</b>현장 위치</h3>
      <AddressField {...{ dest, setDest, picking, setPicking }} />

      <h3><b className="step">2</b>비교할 자재</h3>
      <label className="sel"><span className="sr">제품군 상세</span>
        <select className="field" value={dq.group} onChange={(ev) => setDq({ group: ev.target.value, spec: [], unit: '' })}>
          <option value="">제품군 상세를 고르세요</option>
          {db.families.map((fam) => <optgroup key={fam.id} label={fam.label}>{db.groups.filter((x) => x.family === fam.id && cand.groupCounts[x.id]).map((x) => <option key={x.id} value={x.id}>{x.label} ({cand.groupCounts[x.id]})</option>)}</optgroup>)}
        </select>
      </label>
      {g && cand.specs.length > 1 && <>
        <h4 className="h4">{dq.group === 'remicon' ? '호칭강도 (MPa)' : dq.group === 'insulation' ? '단열재 종류' : dq.group === 'ascon' ? '종류·용도' : '규격'}</h4>
        <Chips options={cand.specs.map((s) => ({ id: s.key, label: s.label }))} value={dq.spec} counts={Object.fromEntries(cand.specs.map((s) => [s.key, s.n]))} onChange={(v) => setDq({ ...dq, spec: v })} />
      </>}
      {g && cand.units.length > 1 && <>
        <h4 className="h4">비교 단위 <span className="dim">단위가 다른 제품끼리는 견주지 않습니다</span></h4>
        <div className="seg full" role="group" aria-label="비교 단위">{cand.units.map((u) => <button key={u.unit} aria-pressed={cand.unit === u.unit} onClick={() => setDq({ ...dq, unit: u.unit })}>{unitLabel(u.unit)} <i>{u.n}</i></button>)}</div>
      </>}
      {g && <p className="note">{cand.sites.length ? `조건에 맞는 공장 ${cand.sites.length}곳 · 제품 ${cand.products}종. 탄소발자국은 ${unitLabel(cand.unit)} 기준으로 견줍니다.` : '조건에 맞는 제품이 없습니다. 규격이나 공장 조건을 줄여 보세요.'}</p>}

      <Acc title={<><b className="step">3</b>공장 조건</>} summary={`${o.maxKm}km 이내${f.scopes.length === 1 ? ` · ${f.scopes[0]}` : ''}${f.regions.length ? ` · ${f.regions.join('+')}` : ''}${f.sido.length ? ` · ${f.sido.join('+')}` : ''}${f.area?.trim() ? ` · ${f.area.trim()}` : ''}`}>
        <h4 className="h4">영향범주</h4>
        <Chips options={SCOPES} value={f.scopes} counts={counts.scopes} onChange={(v) => set({ scopes: v })} />
        <RegionPicker f={f} set={set} counts={counts} sido={db.sido} sites={db.sites} />
        <label className="check"><input type="checkbox" checked={f.validOnly} onChange={(ev) => set({ validOnly: ev.target.checked })} />유효기간이 지난 인증 빼기</label>
        <div className="latlng"><label>최대 거리 (km)<input className="field" {...num('maxKm')} /></label><label>직선거리 우회계수<input className="field" {...num('detour')} /></label></div>
        <p className="note">우회계수 1.3은 국내 5~100km 구간에서 도로거리와 직선거리의 비(중앙값 1.28~1.35)를 쓴 값입니다.</p>
      </Acc>
      {others.length > 0 && <p className="note">함께 적용 중: {others.join(', ')} <button className="link" onClick={() => set({ q: '', soonOnly: false, roughOk: true })}>해제</button></p>}

      <Acc title={<><b className="step">4</b>중요도</>} summary={preset ? PRESETS[preset].label : wText(w)} open>
        <div className="seg full">{Object.entries(PRESETS).map(([k, x]) => <button key={k} aria-pressed={preset === k} onClick={() => setW(x.w)}>{x.label}</button>)}</div>
        <label className="slider dual"><span><em>거리 <b>{w}%</b></em><em>탄소 <b>{100 - w}%</b></em></span>
          <input type="range" min="0" max="100" step="5" value={100 - w} onChange={(ev) => setW(100 - +ev.target.value)} aria-label="탄소발자국 중요도" /></label>
        <p className="note">거리와 탄소발자국을 후보 안에서 각각 0~100점으로 바꾼 뒤(가장 가깝거나 가장 낮으면 100점) 중요도로 더합니다.</p>
      </Acc>
      <div className="runbar">{ran && hasResult ? <button className="primary wide only-mobile" onClick={onResult}>결과 보기</button> : <button className="primary wide" disabled={!dest || !g || !cand.sites.length} onClick={onRun}>{!dest ? '현장 주소를 먼저 검색하세요' : !g ? '비교할 제품군 상세를 고르세요' : `${cand.sites.length}곳에서 최적 공장 찾기`}</button>}</div>
    </Panel>
  );
}

export function ResultPanel({ res, db, dq, unit, pick, setPick, o, w, roadMode, setRoadMode, roadState, setMaxKm, onDetail, onCsv, onClose, onHide, onInputs }) {
  const { rows, best, excluded } = res;
  const val = { distance: (r) => `${fmt(r.km)} km`, carbon: (r) => `${sig(r.carbon)} ${unitLabel(unit)}` };
  const ex = [excluded.far && `거리 초과 ${excluded.far}곳`, excluded.noRoad && `도로 연결 없음 ${excluded.noRoad}곳`, excluded.noCoord && `좌표 없음 ${excluded.noCoord}곳`].filter(Boolean);
  const g = db.group[dq.group];
  return (
    <Panel title={`추천 ${rows.length}곳`} side="right" onClose={onClose} onHide={onHide} className="decide-out" action={rows.length > 0 && <button className="link" onClick={onCsv}>CSV</button>}>
      <button className="link only-mobile" onClick={onInputs}>← 조건 바꾸기</button>
      <p className="note"><b>{g.label}</b>{dq.spec.length ? ` · ${dq.spec.map((s) => (/^\d/.test(s) ? `${s} MPa` : s)).join(', ')}` : ''} · {unitLabel(unit)} · {wText(w)}</p>
      <div className="seg full" role="group" aria-label="거리 기준"><button aria-pressed={!roadMode} onClick={() => setRoadMode(false)}>직선 추정</button><button aria-pressed={roadMode} onClick={() => setRoadMode(true)}>{roadState.busy ? '도로거리 계산 중' : '실제 도로거리'}</button></div>
      <p className="note">{roadState.error ? `${roadState.error}. 직선 추정값을 표시합니다.` : roadMode ? (roadState.ready ? '도로망 최단시간 경로 기준입니다(OSRM).' : '도로거리를 받는 동안 직선 추정값을 표시합니다.') : `직선거리 × ${o.detour} 추정입니다. 실제 도로거리를 고르면 현장 좌표가 OSRM 서버로 전송됩니다.`}</p>
      {!rows.length ? <div className="empty"><p>조건 안에 공장이 없습니다. {res.nearestFar ? `가장 가까운 공장은 ${res.nearestFar.name}, ${fmt(res.nearestFar.km, 0)} km입니다.` : '조건을 줄여 보세요.'}</p>{res.nearestFar && <button className="primary" onClick={() => setMaxKm(Math.ceil((res.nearestFar.km * 1.3) / 10) * 10)}>최대 거리를 {Math.ceil((res.nearestFar.km * 1.3) / 10) * 10} km로 늘리기</button>}</div> : <>
        <div className="winners">{[['종합 1위', best.score, null], ['최단 거리', best.distance, val.distance], ['최저 탄소', best.carbon, val.carbon]].map(([t, r, v]) => r && <button key={t} aria-pressed={pick === r.s.id} onClick={() => setPick(r.s.id)}><span>{t}</span><b>{r.s.company}</b><i>{v ? v(r) : `${fmt(r.score, 0)}점`}</i></button>)}</div>
        {rows.length > 2 && <Scatter rows={rows} pick={pick} setPick={setPick} unit={unit} />}
        <ol className="ranks">{rows.slice(0, 40).map((r, i) => {
          const open = pick === r.s.id;
          return (
            <li key={r.s.id} className={open ? 'open' : ''}>
              <button className="rk" aria-expanded={open} onClick={() => setPick(open ? null : r.s.id)}>
                <b className="no">{i + 1}</b>
                <span><strong>{r.s.company}</strong><span className="sub">{fmt(r.km)} km{r.min !== null && ` · ${r.min}분`} · {val.carbon(r)}</span></span>
                <b className="sc">{fmt(r.score, 0)}</b>
                <i className="meter"><i style={{ width: `${r.score}%` }} /></i>
              </button>
              {open && <div className="why">
                <table><tbody>{[['distance', '수송거리'], ['carbon', '탄소발자국']].map(([k, l]) => <tr key={k}><th>{l}</th><td>{val[k](r)}</td><td><i className="meter"><i style={{ width: `${r.sc[k] * 100}%` }} /></i></td><td className="num">+{fmt(r.sc[k] * (k === 'distance' ? w : 100 - w), 0)}</td></tr>)}</tbody></table>
                <p className="note"><Scope p={r.p} /> {r.p.product}{r.others > 0 && ` (이 공장의 조건 맞는 제품 ${r.others + 1}종 중 최저)`}</p>
                <p className="note">인증번호 {r.p.certNo} · 유효기간 ~{ymd(r.p.end)}{r.p.soon ? ` (D-${r.p.left})` : ''}</p>
                <p className="note">{r.s.address}</p>
                <p className="note">중요도를 0~100%로 바꿔 본 11가지 중 <b>{fmt(r.stability * 100, 0)}%</b>에서 1위{r.pareto && rows.length > 1 && ' · 거리와 탄소가 모두 더 나은 공장 없음'}</p>
                <button onClick={() => onDetail(r.s.id)}>공장 상세</button>
              </div>}
            </li>);
        })}</ol>
        {rows.length > 40 && <p className="note">40위까지 표시했습니다. 전체는 CSV로 받을 수 있습니다.</p>}
      </>}
      {ex.length > 0 && <p className="note exline">제외: {ex.join(', ')}</p>}
    </Panel>
  );
}

function Scatter({ rows, pick, setPick, unit }) {
  const W = 308, H = 168, L = 44, B = 26, T = 8, R = 10;
  const xs = rows.map((r) => r.km), ys = rows.map((r) => r.carbon);
  const ext = (a) => { const lo = Math.min(...a), hi = Math.max(...a), p = (hi - lo) * 0.08 || Math.abs(hi) * 0.05 || 1; return [Math.max(0, lo - p), hi + p]; };
  const [x0, x1] = ext(xs), [y0, y1] = ext(ys);
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R), Y = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - B - T);
  const front = rows.filter((r) => r.pareto).sort((a, b) => a.km - b.km);
  return (
    <figure className="scatter">
      <figcaption>거리 × 탄소발자국 <span><i />둘 다 더 나은 공장 없음</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="수송거리와 탄소발자국 분포">
        {[0, 0.5, 1].map((t) => { const y = y0 + (y1 - y0) * t, x = x0 + (x1 - x0) * t; return <g key={t}><line x1={L} x2={W - R} y1={Y(y)} y2={Y(y)} /><text x={L - 6} y={Y(y) + 3} textAnchor="end">{sig(y)}</text><text x={X(x)} y={H - B + 14} textAnchor={t === 0 ? 'start' : t === 1 ? 'end' : 'middle'}>{fmt(x, 0)}{t === 1 ? ' km' : ''}</text></g>; })}
        {front.length > 1 && <polyline points={front.map((r) => `${X(r.km)},${Y(r.carbon)}`).join(' ')} />}
        {[...rows].reverse().map((r) => <circle key={r.s.id} className={`${r.pareto ? 'p' : ''} ${pick === r.s.id ? 'on' : ''}`} cx={X(r.km)} cy={Y(r.carbon)} r={pick === r.s.id ? 6.5 : 4.5} onClick={() => setPick(r.s.id)}><title>{`${r.s.company}: ${fmt(r.km)} km, ${sig(r.carbon)} ${unitLabel(unit)}`}</title></circle>)}
      </svg>
    </figure>
  );
}

export { carbonCmp, unitText };
