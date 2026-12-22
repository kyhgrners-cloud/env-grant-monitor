import { useEffect, useMemo, useState } from 'react';
import { api, calcLca, downloadCsv, fmt, STATUS, when } from './lib.js';
import { label } from './parts.jsx';

const QUALITY = ['실측', '계산', '추정'];
const BOUNDARY = { gate: 'Gate-to-Gate (사업장 안)', collect: '수거 ~ 재생원료 출하', cradle: 'Cradle-to-Gate' };
const row = (o = {}) => ({ name: '', process: '', amount: '', unit: '', factorId: '', quality: '추정', note: '', ...o });

/** 업체의 공정으로 입력 항목을 미리 만든다 */
function template(f, meta) {
  const inputs = f.processes.map((p) => {
    const kw = f.powerByProcess[p];
    return row({ name: `전력 · ${label(meta.processes, p)}`, process: p, unit: 'kWh', factorId: 'grid', quality: kw ? '계산' : '실측', note: kw ? `설치동력 ${kw} kW` : '' });
  });
  if (f.processes.includes('wash')) inputs.push(row({ name: '공업용수', process: 'wash', unit: 'm³', factorId: 'water', quality: '실측' }));
  if (f.processes.includes('energy') || f.processes.includes('pyrolysis')) inputs.push(row({ name: '보조연료(LNG)', unit: 'Nm³', factorId: 'lng', quality: '실측' }));
  inputs.push(row({ name: '경유(지게차 등)', unit: 'L', factorId: 'diesel', quality: '실측' }));
  const product = f.method === 'mechanical' ? '재생원료·제품' : f.method === 'chemical' ? '열분해유' : f.method === 'energy' ? '고형연료·열' : '가공 재활용원료';
  return { boundary: 'gate', treated: '', author: '', memo: '', inputs, outputs: [row({ name: product, unit: 't', quality: '실측' }), row({ name: '잔재물 매립', unit: 't', factorId: 'landfill', quality: '실측' }), row({ name: '잔재물 소각', unit: 't', factorId: 'incineration', quality: '실측' })] };
}

export default function LcaView({ db, edit, setEdit, reload, onFacility }) {
  const [status, setStatus] = useState('');
  const [picker, setPicker] = useState('');
  const rec = edit?.id ? db.lca.find((r) => r.id === edit.id) : null;
  const facility = edit?.facility || (rec && db.facilities.find((f) => f.id === rec.facility_id));

  if (edit && (facility || rec)) return <Editor key={edit.id || `new-${facility.id}`} {...{ db, rec, facility, setEdit, reload, onFacility }} flash={edit.msg} />;

  const shown = db.lca.filter((r) => !status || r.status === status);
  const hits = picker.trim() ? db.facilities.filter((f) => `${f.name} ${f.address}`.includes(picker.trim())).slice(0, 8) : [];
  const covered = new Set(db.lca.map((r) => r.facility_id)).size;
  const exportAll = () => downloadCsv('LCA_등록현황.csv', ['업체', '연도', '상태', '경계', '연간 처리량(t)', 'GWP 합계(kgCO2e/년)', 'GWP(kgCO2e/t)', '제외 항목', '수정일'],
    shown.map((r) => { const c = calcLca(r.data, db.factors); return [r.facility_name, r.year, STATUS[r.status], BOUNDARY[r.data.boundary], r.data.treated, c.rows.length ? c.total.toFixed(1) : '', c.perTon?.toFixed(2) ?? '', c.missing.join(' / '), r.updated]; }));
  return (
    <main className="page">
      <div className="banner"><div><h1>LCA 관리</h1><p>업체별 투입·산출 데이터를 등록하고 검토 상태와 계산 근거를 함께 관리합니다.</p></div></div>
      <div className="two">
        <section className="card">
          <h2>새 LCA 등록</h2>
          <p className="note">업체를 고르면 설비·공정에 맞춰 입력 항목을 만들어 드립니다.</p>
          <input className="field" type="search" placeholder="업체명이나 주소 입력" aria-label="LCA를 등록할 업체 검색" value={picker} onChange={(e) => setPicker(e.target.value)} />
          {hits.map((f) => <button key={f.id} className="hit" onClick={() => setEdit({ facility: f })}><b>{f.name}</b><span>{f.sido} {f.sigungu} · {f.processes.map((p) => label(db.meta.processes, p)).join(' → ')}</span></button>)}
          {picker.trim() && !hits.length && <p className="none">일치하는 업체가 없습니다.</p>}
        </section>
        <section className="card stats">
          <div><b>{db.lca.length}</b><span>등록 기록</span></div>
          <div><b>{covered}</b><span>등록 업체 / {db.facilities.length}</span></div>
          <div><b>{db.lca.filter((r) => r.status === 'review').length}</b><span>검토 대기</span></div>
          <div><b>{db.lca.filter((r) => r.status === 'verified').length}</b><span>확정</span></div>
        </section>
      </div>
      <section className="card">
        <div className="chead"><h2>등록 현황</h2><div className="seg">{[['', '전체'], ...Object.entries(STATUS)].map(([k, l]) => <button key={k} aria-pressed={status === k} onClick={() => setStatus(k)}>{l}</button>)}</div>{shown.length > 0 && <button onClick={exportAll}>CSV 내려받기</button>}</div>
        {!shown.length ? <p className="none">{status ? '해당 상태의 기록이 없습니다.' : '아직 등록된 LCA가 없습니다. 위에서 업체를 골라 시작하세요.'}</p> : (
          <div className="table-wrap"><table><thead><tr><th>업체</th><th>연도</th><th>상태</th><th className="num">처리량</th><th className="num">GWP</th><th>계산 제외</th><th>수정</th></tr></thead>
            <tbody>{shown.map((r) => { const c = calcLca(r.data, db.factors); return <tr key={r.id}><td><button className="link strong" onClick={() => setEdit({ id: r.id })}>{r.facility_name}</button></td><td>{r.year}</td><td><span className={`st ${r.status}`}>{STATUS[r.status]}</span></td><td className="num">{r.data.treated ? `${fmt(r.data.treated)} t` : '–'}</td><td className="num">{c.perTon === null ? '–' : `${fmt(c.perTon)} kgCO₂e/t`}</td><td>{c.missing.length ? `${c.missing.length}건` : '없음'}</td><td>{when(r.updated)}</td></tr>; })}</tbody></table></div>
        )}
      </section>
      <Factors factors={db.factors} reload={reload} />
    </main>
  );
}

function Factors({ factors, reload }) {
  const [draft, setDraft] = useState({});
  const [msg, setMsg] = useState('');
  const save = async (f) => {
    try { await api(`/factors/${f.id}`, { method: 'PUT', body: { ...f, ...draft[f.id] } }); setDraft((d) => { const n = { ...d }; delete n[f.id]; return n; }); setMsg(`${f.label} 계수를 저장했습니다`); await reload(); }
    catch (e) { setMsg(e.message); }
  };
  const ch = (id, patch) => setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  return (
    <section className="card">
      <div className="chead"><h2>배출계수</h2></div>
      <p className="note">기본값은 초기 검토용입니다. 제출·검증에 쓰기 전에 국가 LCI DB나 공식 고시 값으로 바꾸세요. 비어 있는 계수는 합계에서 제외되고 화면에 표시됩니다.</p>
      <div className="table-wrap"><table><thead><tr><th>항목</th><th>값 (kgCO₂e / 단위)</th><th>출처</th><th><span className="sr">저장</span></th></tr></thead>
        <tbody>{factors.map((f) => { const d = { ...f, ...draft[f.id] }; return (
          <tr key={f.id}><td>{f.label}</td>
            <td className="nowrap"><input className="field n" type="number" step="any" placeholder="미설정" aria-label={`${f.label} 계수`} value={d.value ?? ''} onChange={(e) => ch(f.id, { value: e.target.value === '' ? null : e.target.value })} /> / {f.unit}</td>
            <td><input className="field" aria-label={`${f.label} 출처`} value={d.source} onChange={(e) => ch(f.id, { source: e.target.value })} title={d.source} /></td>
            <td>{draft[f.id] && <button onClick={() => save(f)}>저장</button>}</td></tr>); })}</tbody></table></div>
      <p className="msg" role="status">{msg}</p>
    </section>
  );
}

function Editor({ db, rec, facility, setEdit, reload, onFacility, flash }) {
  const [year, setYear] = useState(rec?.year || new Date().getFullYear());
  const [status, setStatus] = useState(rec?.status || 'draft');
  const [data, setData] = useState(() => rec?.data || template(facility, db.meta));
  const [hours, setHours] = useState({ h: 2400, load: 70 });
  const [msg, setMsg] = useState(flash || '');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(!rec);
  const [ask, setAsk] = useState(false);
  const calc = useMemo(() => calcLca(data, db.factors), [data, db.factors]);
  const powered = facility ? data.inputs.filter((r) => facility.powerByProcess[r.process] && r.unit === 'kWh') : [];
  const name = facility?.name || rec.facility_name;
  useEffect(() => { const w = (e) => { if (dirty) e.preventDefault(); }; addEventListener('beforeunload', w); return () => removeEventListener('beforeunload', w); }, [dirty]);

  const up = (patch) => { setData((d) => ({ ...d, ...patch })); setDirty(true); setMsg(''); };
  const upRow = (side, i, patch) => up({ [side]: data[side].map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const fill = () => up({ inputs: data.inputs.map((r) => {
    const kw = r.unit === 'kWh' && facility.powerByProcess[r.process];
    return kw ? { ...r, amount: +(kw * hours.h * (hours.load / 100)).toFixed(0), quality: '계산', note: `${kw} kW × ${hours.h} h × 부하율 ${hours.load}%` } : r;
  }) });
  const save = async (st) => {
    setBusy(true); setMsg('');
    try {
      const body = { facility_id: facility?.id, year: +year, status: st, data };
      const saved = rec ? await api(`/lca/${rec.id}`, { method: 'PUT', body }) : await api('/lca', { method: 'POST', body });
      setStatus(st); setDirty(false);
      await reload();
      setEdit({ id: saved.id, msg: ` 상태로 저장했습니다` });
      setMsg(`${STATUS[st]} 상태로 저장했습니다`);
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const del = async () => { try { await api(`/lca/${rec.id}`, { method: 'DELETE' }); await reload(); setEdit(null); } catch (e) { setMsg(e.message); } };
  const max = Math.max(1, ...calc.rows.map((r) => Math.abs(r.kg)));

  const table = (side, title) => (
    <>
      <div className="chead"><h2>{title}</h2><button onClick={() => up({ [side]: [...data[side], row({ unit: side === 'outputs' ? 't' : '' })] })}>항목 추가</button></div>
      <div className="table-wrap"><table className="edit">
        <thead><tr><th>항목</th><th>연간 수량</th><th>단위</th><th>배출계수</th><th>자료</th><th>근거</th><th><span className="sr">삭제</span></th></tr></thead>
        <tbody>{data[side].map((r, i) => (
          <tr key={i}>
            <td><input className="field" aria-label="항목 이름" value={r.name} onChange={(e) => upRow(side, i, { name: e.target.value })} /></td>
            <td><input className="field n" type="number" step="any" aria-label={`${r.name} 수량`} value={r.amount ?? ''} onChange={(e) => upRow(side, i, { amount: e.target.value })} /></td>
            <td><input className="field u" aria-label={`${r.name} 단위`} value={r.unit} onChange={(e) => upRow(side, i, { unit: e.target.value })} /></td>
            <td><select className="field" aria-label={`${r.name} 배출계수`} value={r.factorId} onChange={(e) => { const x = db.factors.find((y) => y.id === e.target.value); upRow(side, i, { factorId: e.target.value, ...(x ? { unit: x.unit } : {}) }); }}><option value="">적용 안 함</option>{db.factors.filter((x) => !x.id.startsWith('proc_')).map((x) => <option key={x.id} value={x.id}>{x.label}{x.value === null ? ' (미설정)' : ''}</option>)}</select></td>
            <td><select className="field" aria-label={`${r.name} 자료 구분`} value={r.quality} onChange={(e) => upRow(side, i, { quality: e.target.value })}>{QUALITY.map((x) => <option key={x}>{x}</option>)}</select></td>
            <td><input className="field" aria-label={`${r.name} 근거`} value={r.note} onChange={(e) => upRow(side, i, { note: e.target.value })} /></td>
            <td><button className="x" aria-label={`${r.name || '항목'} 삭제`} onClick={() => up({ [side]: data[side].filter((_, j) => j !== i) })}>×</button></td>
          </tr>))}</tbody>
      </table></div>
    </>
  );
  return (
    <main className="page">
      <div className="phead">
        <div><button className="link" onClick={() => (!dirty || !rec || confirm('저장하지 않은 변경이 있습니다. 나갈까요?')) && setEdit(null)}>← LCA 목록</button><h1>{name}</h1>
          <p>{facility ? <>{facility.address} · <button className="link" onClick={() => onFacility(facility.id)}>지도에서 보기</button></> : '현재 목록에서 제외된 업체입니다'}</p></div>
        <span className={`st big ${status}`}>{STATUS[status]}{dirty && rec ? ' · 수정됨' : ''}</span>
      </div>
      <div className="editor">
        <section className="card">
          <div className="grid3">
            <label>기준연도<input className="field" type="number" min="2000" max="2100" value={year} onChange={(e) => { setYear(e.target.value); setDirty(true); }} /></label>
            <label>시스템 경계<select className="field" value={data.boundary} onChange={(e) => up({ boundary: e.target.value })}>{Object.entries(BOUNDARY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>연간 폐플라스틱 처리량 (t)<input className="field" type="number" min="0" step="any" value={data.treated ?? ''} onChange={(e) => up({ treated: e.target.value })} /></label>
          </div>
          {powered.length > 0 && (
            <div className="helper"><b>설비 동력으로 전력량 채우기</b><span>등록 동력 {fmt(facility.powerKw)} kW</span>
              <label>연간 가동시간<input className="field n" type="number" min="0" max="8760" value={hours.h} onChange={(e) => setHours({ ...hours, h: +e.target.value })} /></label>
              <label>부하율 %<input className="field u" type="number" min="0" max="100" value={hours.load} onChange={(e) => setHours({ ...hours, load: +e.target.value })} /></label>
              <button onClick={fill}>전력량 계산</button><p className="note">가동시간과 부하율은 예시값입니다. 전력 고지서 값이 있으면 실측으로 바꾸세요.</p></div>
          )}
          {table('inputs', '투입')}
          {table('outputs', '산출')}
          <div className="grid3"><label>작성자<input className="field" value={data.author} onChange={(e) => up({ author: e.target.value })} /></label><label className="span2">메모<input className="field" value={data.memo} onChange={(e) => up({ memo: e.target.value })} /></label></div>
        </section>
        <aside className="card result">
          <h2>지구온난화 영향 (GWP)</h2>
          <p className="hero">{calc.perTon === null ? '계산 전' : fmt(calc.perTon)}</p>
          <p className="note">{calc.perTon === null ? '처리량과 투입 수량을 입력하면 계산됩니다' : 'kgCO₂e / 폐플라스틱 1톤 처리'}</p>
          {calc.rows.length > 0 && <><p className="total">연간 합계 <b>{fmt(calc.total, 0)} kgCO₂e</b></p>
            <ul className="bars">{calc.rows.map((r, i) => <li key={i} title={`${r.name}: ${fmt(r.kg)} kgCO₂e`}><span>{r.name}</span><b>{fmt(r.kg, 0)}</b><i style={{ width: `${(Math.abs(r.kg) / max) * 100}%` }} /></li>)}</ul></>}
          {calc.balance !== null && <p className={`balance ${Math.abs(calc.balance - 100) > 5 ? 'warn' : ''}`}>물질수지 {fmt(calc.balance)}% {Math.abs(calc.balance - 100) > 5 ? '· 처리량과 산출량 차이가 5%를 넘습니다' : ''}</p>}
          {calc.missing.length > 0 && <details open={calc.missing.length < 4}><summary>합계에서 제외된 항목 {calc.missing.length}건</summary><ul className="miss">{calc.missing.map((m, i) => <li key={i}>{m}</li>)}</ul></details>}
          <div className="actions">
            <button className="primary" disabled={busy} onClick={() => save('draft')}>초안 저장</button>
            <button disabled={busy} onClick={() => save('review')}>검토 요청</button>
            {rec && <button disabled={busy} onClick={() => save('verified')}>확정</button>}
          </div>
          <p className="msg" role="status">{msg}</p>
          {rec && (ask ? <p className="note">이 기록을 지웁니다. 되돌릴 수 없습니다. <button className="link danger" onClick={del}>삭제</button> <button className="link" onClick={() => setAsk(false)}>취소</button></p> : <button className="link" onClick={() => setAsk(true)}>기록 삭제</button>)}
        </aside>
      </div>
    </main>
  );
}
