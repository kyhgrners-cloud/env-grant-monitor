import { useState } from 'react';
import { coord, FLAG_LABELS, fmt, pinSvg, STATUS, calcLca } from './lib.js';

export const Pin = ({ method, meta, size = 16 }) => {
  const m = meta.methods.find((x) => x.id === method);
  return <span className="pin" role="img" aria-label={m.label} dangerouslySetInnerHTML={{ __html: pinSvg(method, m.color, size) }} />;
};
export const label = (list, id) => list.find((x) => x.id === id)?.label || id;

export function Chips({ options, value, counts, onChange, meta }) {
  return (
    <div className="chips">
      {options.map((o) => {
        const id = o.id ?? o, on = value.includes(id), n = counts[id] || 0;
        return (
          <button key={id} className="chip" aria-pressed={on} disabled={!n && !on} onClick={() => onChange(on ? value.filter((v) => v !== id) : [...value, id])}>
            {o.color && <Pin method={id} meta={meta} size={14} />}{o.label ?? o}<i>{n}</i>
          </button>
        );
      })}
    </div>
  );
}


export function FacilityRow({ f, meta, selected, onSelect, distance, hasLca }) {
  return (
    <button className="row" aria-current={selected || undefined} onClick={() => onSelect(f.id)}>
      <Pin method={f.method} meta={meta} />
      <span>
        <b>{f.name}{hasLca && <em className="tag">LCA</em>}</b>
        <span className="sub">{f.sido} {f.sigungu}{distance !== undefined && ` · ${fmt(distance)} km`}</span>
        <span className="flow">{f.processes.map((p) => label(meta.processes, p)).join(' → ')}</span>
      </span>
    </button>
  );
}

export function Detail({ f, meta, lca, factors, onClose, onLca, onRadius, onLocate, onDest }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(`${f.lat}, ${f.lng}`); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 클립보드 권한 없음 */ } };
  const procs = meta.processes.filter((p) => f.processes.includes(p.id));
  return (
    <aside className="detail" aria-label={`${f.name} 상세`}>
      <button className="close" onClick={onClose} aria-label="닫기">×</button>
      <p className="kind"><Pin method={f.method} meta={meta} size={14} />{f.methods.map((m) => label(meta.methods, m)).join(', ')}</p>
      <h1>{f.name}</h1>
      <p className="addr">{f.address}</p>
      {f.lat ? (
        <div className="coord">
          <span>{coord(f)}</span>
          <button className="link" onClick={copy}>{copied ? '복사됨' : '좌표 복사'}</button>
        </div>
      ) : <p className="addr">등록된 좌표가 없습니다</p>}
      {f.lat && <div className="btns"><button onClick={() => onLocate(f)}>위치로 이동</button><button onClick={() => onRadius(f)}>반경 보기</button><button onClick={() => onDest(f)}>도착지로 지정</button></div>}

      {f.flags.length > 0 && <ul className="flags">{f.flags.map((x) => <li key={x}>{FLAG_LABELS[x]}</li>)}</ul>}

      <h2>공정 흐름</h2>
      <ol className="vflow">
        {procs.map((p) => <li key={p.id}><b>{p.label}</b>{f.powerByProcess[p.id] ? <span>{fmt(f.powerByProcess[p.id])} kW</span> : f.processSource[p.id] === 'special' ? <span>전문처리분야 기준</span> : null}</li>)}
      </ol>
      <p className="note">공정은 일반적인 처리 순서로 정렬했으며 실제 라인 순서와 다를 수 있습니다.</p>
      {f.powerKw > 0 && <p className="note">설치동력 합계 {fmt(f.powerKw)} kW. 등록된 마력(HP)을 0.7457로 환산했습니다.</p>}
      {f.equipment && <p className="raw"><span>등록 원문</span>{f.equipment}</p>}

      <h2>LCA 정보</h2>
      {lca.length === 0 ? <p className="note">아직 등록된 LCA가 없습니다. {f.powerKw > 0 ? '설비 동력을 불러와 전력 투입부터 시작할 수 있습니다.' : '공정별 입력 항목을 만들어 시작할 수 있습니다.'}</p> : (
        <ul className="lca-mini">{lca.map((r) => { const c = calcLca(r.data, factors); return <li key={r.id}><button onClick={() => onLca({ id: r.id })}><b>{r.year}년</b><span className={`st ${r.status}`}>{STATUS[r.status]}</span><span>{c.perTon === null ? '계산 전' : `${fmt(c.perTon)} kgCO₂e/t`}</span></button></li>; })}</ul>
      )}
      <button className="primary wide" onClick={() => onLca({ facility: f })}>LCA 등록</button>

      <h2>등록 정보</h2>
      <dl>
        <dt>업종</dt><dd>{f.biz.join(', ')}</dd>
        <dt>플라스틱 품목</dt><dd>{f.plasticCodes.map((c) => <span key={c} className="code"><code>{c}</code>{meta.plasticCodes[c]}</span>)}{f.otherCodeCount > 0 && <span className="code">그 외 폐기물 {f.otherCodeCount}종</span>}</dd>
        <dt>전화번호</dt><dd>{f.tel || '미등록'}</dd>
        <dt>영업구역</dt><dd>{f.area || '미등록'}</dd>
        <dt>허가일자</dt><dd>{f.permit || '미등록'}</dd>
        <dt>관리기관</dt><dd>{f.org}</dd>
        <dt>기준일</dt><dd>{f.dataDate}</dd>
      </dl>
    </aside>
  );
}
