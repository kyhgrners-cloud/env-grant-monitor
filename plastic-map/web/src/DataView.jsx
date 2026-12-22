import { useEffect, useState } from 'react';
import { api, fmt, when } from './lib.js';

const KIND = { added: '신규', changed: '변경', removed: '목록 제외' };

export default function DataView({ db, reload, onFacility }) {
  const { status, meta } = db;
  const { funnel: fn, coverage } = status;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [reason, setReason] = useState('no_equipment');
  const [ex, setEx] = useState([]);
  useEffect(() => { api(`/excluded?reason=${reason}`).then(setEx, () => setEx([])); }, [reason, status]);
  const sync = async () => {
    setBusy(true); setMsg('');
    try { const r = await api('/sync', { method: 'POST' }); setMsg(r.ok ? `동기화 완료: ${r.facilities}곳 (신규 ${r.added}, 변경 ${r.changed}, 제외 ${r.removed})` : `동기화 실패: ${r.message}`); await reload(); }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const last = status.syncs.find((s) => s.ok);
  const steps = fn ? [['전국 폐기물처리업소', fn.total], ['플라스틱 품목 취급', fn.plastic], ['재활용업', fn.recycling], ['설비·처리방법 확인', fn.qualifiedRows], ['중복 통합 후 업체', fn.facilities]] : [];
  const cov = coverage ? meta.sido.filter((s) => coverage[s]).map((s) => ({ s, ...coverage[s], pct: (coverage[s].disclosed / coverage[s].total) * 100 })).sort((a, b) => b.total - a.total) : [];
  const maxT = Math.max(1, ...cov.map((c) => c.total));
  return (
    <main className="page">
      <div className="banner"><div><h1>데이터 현황</h1><p>공공데이터포털 전국폐기물처리업소표준데이터를 주기적으로 받아 변경 내용을 기록합니다.</p></div></div>
      <div className="two">
        <section className="card">
          <div className="chead"><h2>동기화</h2>{!status.cloud && <button className="primary" disabled={busy} onClick={sync}>{busy ? '동기화 중' : '지금 동기화'}</button>}</div>
          {status.cloud ? <>
            <dl><dt>연결 방식</dt><dd>G-PM 내장판 (공공데이터 스냅샷)</dd><dt>최근 수집</dt><dd>{when(last?.at)}</dd></dl>
            <p className="flags-one">G-PM 내장판은 공공데이터를 직접 받지 않고, 관리자 컴퓨터에서 동기화한 업체 목록 스냅샷을 씁니다. LCA 기록과 배출계수는 이 브라우저에만 저장되며 다른 사람·기기와 공유되지 않습니다.</p>
          </> : <>
            <dl><dt>연결 방식</dt><dd>{status.apiReady ? '오픈API 연결됨' : 'CSV 파일 (인증키 미설정)'}</dd><dt>최근 성공</dt><dd>{when(last?.at)}</dd><dt>다음 예정</dt><dd>{when(status.nextSync)} ({status.syncHours}시간마다)</dd></dl>
            {!status.apiReady && <p className="flags-one">지금은 폴더의 CSV를 읽고 있어 새 정보가 자동으로 들어오지 않습니다. 공공데이터포털에서 발급받은 인증키를 프로젝트 폴더의 .env 파일에 DATA_GO_KR_KEY로 적고 서버를 다시 시작하면 API로 전환됩니다.</p>}
          </>}
          <p className="msg" role="status">{msg}</p>
          <ul className="log">{status.syncs.slice(0, 5).map((s) => <li key={s.id}><span>{when(s.at)}</span><b className={s.ok ? '' : 'bad'}>{s.ok ? '성공' : '실패'}</b><span>{s.source.startsWith('csv') ? 'CSV' : 'API'}{s.summary ? ` · 신규 ${s.summary.added}, 변경 ${s.summary.changed}, 제외 ${s.summary.removed}` : ''}{s.message ? ` · ${s.message}` : ''}</span></li>)}</ul>
        </section>
        <section className="card">
          <h2>선별 과정</h2>
          <ul className="bars funnel">{steps.map(([l, v]) => <li key={l} title={`${l} ${fmt(v)}건`}><span>{l}</span><b>{fmt(v, 0)}</b><i style={{ width: `${(v / fn.total) * 100}%` }} /></li>)}</ul>
        </section>
      </div>
      <section className="card">
        <h2>시도별 설비 공개율</h2>
        <p className="note">재활용업으로 등록된 플라스틱 취급 허가 중 설비·처리방법이 적힌 비율입니다. 비율이 낮은 지역은 업체가 없는 것이 아니라 지자체가 설비를 등록하지 않아 지도에서 빠진 것입니다.</p>
        <div className="cov-legend"><span><i className="a" />설비 확인</span><span><i className="b" />미기재(제외)</span></div>
        <ul className="cov">{cov.map((c) => <li key={c.s} title={`${c.s}: ${c.total}건 중 ${c.disclosed}건 확인`}><span>{c.s}</span><div><i className="a" style={{ width: `${(c.disclosed / maxT) * 100}%` }} /><i className="b" style={{ width: `${((c.total - c.disclosed) / maxT) * 100}%` }} /></div><b>{c.disclosed}/{c.total}</b><em>{fmt(c.pct, 0)}%</em></li>)}</ul>
      </section>
      <div className="two">
        <section className="card">
          <h2>제외된 업체</h2>
          <div className="chips">{Object.entries(meta.exclusionLabels).map(([k, l]) => <button key={k} className="chip" aria-pressed={reason === k} onClick={() => setReason(k)}>{l}<i>{fn?.excluded[k] || 0}</i></button>)}</div>
          <ul className="log scroll">{ex.map((e, i) => <li key={i}><b>{e.name}</b><span>{e.address}{e.equipment ? ` · ${e.equipment}` : ''}</span></li>)}{!ex.length && <li>해당 업체가 없습니다.</li>}</ul>
        </section>
        <section className="card">
          <h2>변경 이력</h2>
          {status.changes.length ? <ul className="log scroll">{status.changes.map((c) => <li key={c.id}><span>{when(c.at)}</span><b>{KIND[c.kind]}</b><span><button className="link" onClick={() => onFacility(c.facility_id)}>{c.name}</button> {c.detail}</span></li>)}</ul> : <p className="none">아직 변경 이력이 없습니다. 다음 동기화부터 신규·변경·제외된 업체가 여기에 쌓입니다.</p>}
        </section>
      </div>
    </main>
  );
}
