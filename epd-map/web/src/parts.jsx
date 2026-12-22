import { useMemo, useState } from 'react';
import { HOW_LABEL } from './gcm.js';
import { applyHint, asset, carbonCmp, carbonRaw, CERT_MODES, coKey, coord, fmt, pickRegions, placeHints, precisionText, REGIONS, sidoIn, sig, unitText, ymd } from './lib.js';

export const Pin = ({ family, size = 16 }) => (
  family ? <img className="pin" src={asset(`img/pins/${family.icon || family.id}.png`)} width={size} height={size} alt={family.label} title={family.label} /> : null
);
export const label = (list, id) => list.find((x) => x.id === id)?.label || id;
/** 미인증 공장 표시: 빈 원(테두리 색 = 제품군 분류). 지도의 미인증 공장 점과 같은 모양 */
export const URing = ({ family, size = 11 }) => (
  <span className="uring" style={{ '--c': family?.color || '#62786e', width: size, height: size }} title={family?.label ? `미인증 공장 · ${family.label}` : '미인증 공장'} aria-hidden="true" />
);

/** 인증 여부: 인증 제품 / 미인증 공장 / 함께 보기. 인증 제품으로 돌아가면 미인증 전용 조건은 지운다 */
export function CertSeg({ f, set, db, full }) {
  if (!CERT_MODES.length) return null;
  return (
    <div className={`seg certseg ${full ? 'full' : ''}`} role="group" aria-label="인증 여부">
      {CERT_MODES.map(([k, l]) => <button key={k} aria-pressed={(f.cert || 'cert') === k} onClick={() => set(k === 'cert' ? { cert: k, ustatus: [], groups: f.groups.filter((g) => !db.group[g]?.uncertOnly) } : { cert: k })}>{l}</button>)}
    </div>
  );
}
/** 미인증 공장의 상태: 미인증 기업 / 인증 기업의 다른 공장 / 인증 없는 제품군. 아무것도 안 고르면 전체 */
export function UStatusChecks({ f, set, db, counts }) {
  const pick = (id, on) => { const next = on ? [...f.ustatus, id] : f.ustatus.filter((v) => v !== id); set({ ustatus: next.length === db.ustatus.length ? [] : next }); };
  return (
    <div className="scopechk" role="group" aria-label="미인증 공장 상태">
      <label className="check"><input type="checkbox" checked={!f.ustatus.length} onChange={() => set({ ustatus: [] })} />전체</label>
      {db.ustatus.map((st) => <label key={st.id} className="check" title={st.hint}><input type="checkbox" checked={f.ustatus.includes(st.id)} onChange={(e) => pick(st.id, e.target.checked)} />{st.label} <i>{fmt(counts.ustatus?.[st.id] || 0, 0)}</i></label>)}
    </div>
  );
}

export function Chips({ options, value, counts, onChange, db, single }) {
  return (
    <div className="chips">
      {options.map((o) => {
        const id = o.id ?? o, on = value.includes(id), n = counts[id] || 0;
        return (
          <button key={id} className="chip" aria-pressed={on} disabled={!n && !on} title={o.title} onClick={() => onChange(on ? value.filter((v) => v !== id) : single ? [id] : [...value, id])}>
            {o.icon && <Pin family={o} size={15} />}{db && o.family && <Pin family={db.family[o.family]} size={12} />}{o.label ?? o}<i>{fmt(n, 0)}</i>
          </button>
        );
      })}
    </div>
  );
}

/** 지역 직접 입력: 시·군·구·읍·면·동 중 하나만 써도 된다. 같은 이름이 여러 곳이면 후보를 눌러 좁힌다 */
export function AreaInput({ f, set, sites }) {
  const v = f.area || '';
  const hints = useMemo(() => placeHints(sites, v), [sites, v]);
  const typing = v.split(/[,/]/).pop().trim();
  return (
    <div className="areain">
      <input className="field" type="search" value={v} placeholder="예: 화성시, 양평군, 정왕동" aria-label="시·군·구·읍·면·동 직접 입력" onChange={(e) => set({ area: e.target.value })} />
      {typing && (hints.length
        ? !(hints.length === 1 && hints[0] === typing) && <div className="areahints">{hints.map((h) => <button key={h} className="chip" aria-pressed={h === typing} onClick={() => set({ area: applyHint(v, h) })}>{h}</button>)}</div>
        : <p className="note">'{typing}'에 맞는 지역이 없습니다. 주소에 쓰인 이름(예: 팔탄면, 정왕동)으로 입력하세요.</p>)}
    </div>
  );
}

/** 권역 → 지역 → 직접 입력. 권역을 고르면 그 권역의 지역만 보이고, 고르지 않으면 전체 지역이 보인다 */
export function RegionPicker({ f, set, counts, sido, sites, rows }) {
  const shown = sidoIn(f.regions, sido).filter((s) => counts.sido[s] || f.sido.includes(s));
  const regionChips = <Chips options={REGIONS.filter((r) => counts.regions[r.id] || f.regions.includes(r.id)).map((r) => ({ ...r, title: r.hint }))} value={f.regions} counts={counts.regions} onChange={(v) => set(pickRegions(f, v))} />;
  const sidoChips = <Chips options={shown} value={f.sido} counts={counts.sido} onChange={(v) => set({ sido: v })} />;
  const sub = f.regions.length ? f.regions.join('·') : '전체';
  const area = <AreaInput f={f} set={set} sites={sites} />;
  if (rows) return <><div className="frow"><span>권역</span>{regionChips}</div><div className="frow"><span>지역 <em className="dim">{sub}</em></span>{sidoChips}</div><div className="frow"><span>직접 입력 <em className="dim">시·군·동</em></span>{area}</div></>;
  return <div className="regionpick"><h4 className="h4">권역 <span className="dim">고르지 않으면 전체</span></h4>{regionChips}<h4 className="h4">지역 <span className="dim">{sub}</span></h4>{sidoChips}<h4 className="h4">직접 입력 <span className="dim">시·군·구·읍·면·동 중 하나만 써도 됩니다</span></h4>{area}</div>;
}

/** 영향범주 표시: 저탄소제품은 환경성적표지를 받은 뒤 탄소 감축을 추가로 인정받은 제품 */
export const Scope = ({ p }) => <em className={`scope ${p.scope === '저탄소제품' ? 'low' : ''}`}>{p.scope === '저탄소제품' ? '저탄소' : '환경성적'}</em>;
export const Validity = ({ p }) => (p.expired ? <em className="vd bad">만료 {ymd(p.end)}</em> : p.soon ? <em className="vd soon">D-{p.left}</em> : null);

export function SiteRow({ s, db, selected, onSelect, distance }) {
  const groups = [...new Set(s.match.map((p) => p.groupLabel))];
  const low = s.match.some((p) => p.scope === '저탄소제품');
  return (
    <button className="row" aria-current={selected || undefined} onClick={() => onSelect(s.id)}>
      <Pin family={db.family[s.family]} />
      <span>
        <b>{s.company}{low && <em className="tag low">저탄소</em>}</b>
        <span className="sub">{s.sido} {s.sigungu}{distance !== undefined && ` · ${fmt(distance)} km`}</span>
        <span className="flow">{groups.slice(0, 3).join(' · ')}{groups.length > 3 && ` 외 ${groups.length - 3}`} · {s.match.length}종</span>
      </span>
    </button>
  );
}

export function UncertRow({ s, db, selected, onSelect, distance }) {
  const groups = [...new Set(s.match.map((it) => it.label))];
  const st = [...new Set(s.match.map((it) => it.statusLabel))];
  return (
    <button className="row urow" aria-current={selected || undefined} onClick={() => onSelect(s.id)}>
      <URing family={db.family[s.family]} />
      <span>
        <b>{s.company}<em className="tag un">미인증</em></b>
        <span className="sub">{s.sido} {s.sigungu}{distance !== undefined && ` · ${fmt(distance)} km`}</span>
        <span className="flow">{groups.slice(0, 3).join(' · ')}{groups.length > 3 && ` 외 ${groups.length - 3}`} · {st.join(', ')}</span>
      </span>
    </button>
  );
}

/** 탄소발자국 단계별 막대 (제조전·제조·사용·폐기) */
function Stages({ c, stages }) {
  const vals = c.stages.map((v) => (v > 0 ? v : 0)), sum = vals.reduce((a, b) => a + b, 0);
  if (!sum) return null;
  return (
    <div className="stages">
      <div className="sbar">{vals.map((v, i) => v > 0 && <i key={i} className={`s${i}`} style={{ width: `${(v / sum) * 100}%` }} title={`${stages[i]} ${sig(v)}`} />)}</div>
      <ul>{c.stages.map((v, i) => v !== null && <li key={i}><i className={`s${i}`} />{stages[i]} <b>{sig(v)}</b></li>)}</ul>
    </div>
  );
}

/** 그리너스 컨설팅 자료(내 PC 전용)와 이어진 제품이면 담당·취득월을 보여준다 */
function GcmLine({ l }) {
  const p = l.project, ym = p.target ? p.target.slice(0, 7).replace('-', '.') : '';
  return <><dt>컨설팅</dt><dd><b className="gtag">그리너스</b> {p.staff.length ? p.staff.join('·') : '담당 미기재'}{ym ? ` · ${ym} 취득` : ''} <span className="dim">({HOW_LABEL[l.how]})</span></dd></>;
}

export function ProductItem({ p, db, open, onToggle, onSite, siteId, gl }) {
  const others = p.siteList.filter((s) => s.id !== siteId);
  return (
    <li className={`prod ${open ? 'open' : ''} ${p.expired ? 'expired' : ''}`}>
      <button className="ph" aria-expanded={open} onClick={onToggle}>
        <span className="pn">{p.product}</span>
        <span className="pm">{gl && <em className="gmark" title={`그리너스 수행 · ${gl.project.staff.join('·')}`}>G</em>}<Scope p={p} /><Validity p={p} />{p.siteList.length > 1 && <em className="multi" title="여러 공장을 묶어 하나의 값으로 인증받은 제품">공장 {p.siteList.length}곳 묶음</em>}<b>{carbonCmp(p)}</b></span>
      </button>
      {open && <div className="pb">
        <dl>
          <dt>제품군</dt><dd>{p.groupLabel}{p.spec?.label ? ` · ${p.spec.label}` : ''}</dd>
          <dt>영향범주</dt><dd>{p.scope}</dd>
          <dt>인증번호</dt><dd>{p.certNo} <span className="dim">({p.certType})</span></dd>
          {gl && <GcmLine l={gl} />}
          <dt>유효기간</dt><dd>{ymd(p.start)} ~ {ymd(p.end)} <span className={p.expired ? 'bad' : 'dim'}>{p.left === null ? '' : p.expired ? `(만료 ${-p.left}일 지남)` : `(${p.left}일 남음)`}</span></dd>
          <dt>탄소발자국</dt><dd>{carbonRaw(p)}{p.carbon.scale !== 1 && <span className="dim"> → {carbonCmp(p)}</span>}</dd>
        </dl>
        <Stages c={p.carbon} stages={db.stages} />
        <table className="imp"><tbody>{p.others.map((o) => <tr key={o.id}><th>{o.label}</th><td className="num">{sig(o.total)}</td><td className="u">{o.unit}</td></tr>)}</tbody></table>
        {p.notes.map((n) => <p key={n} className="note">{n}</p>)}
        {others.length > 0 && <div className="sitesin">
          <b>이 값에 포함된 공장 {p.siteList.length}곳</b>
          <p>인증서의 환경성적은 아래 공장들을 함께 산정한 하나의 값입니다. 공장별 값이 따로 있지 않습니다.</p>
          <ol>{p.siteList.map((x) => <li key={x.id} className={x.id === siteId ? 'me' : ''}>{x.id === siteId ? <span><em>이 공장</em> {x.address}</span> : <button className="link" onClick={() => onSite(x.id)}>{x.address}</button>}</li>)}</ol>
        </div>}
      </div>}
    </li>
  );
}

export function Detail({ s, db, visible, onClose, onRadius, onLocate, onSite, gcm }) {
  const [copied, setCopied] = useState(false);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(null);
  const copy = async () => { try { await navigator.clipboard.writeText(`${s.lat}, ${s.lng}`); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 클립보드 권한 없음 */ } };
  const list = all || !visible ? s.products : visible;
  const hidden = s.products.length - (visible?.length ?? s.products.length);
  const byGroup = new Map();
  for (const p of [...list].sort((a, b) => (a.carbon.cmp ?? 1e12) - (b.carbon.cmp ?? 1e12))) (byGroup.get(p.groupLabel) ?? byGroup.set(p.groupLabel, []).get(p.groupLabel)).push(p);
  const fams = [...new Set(s.products.map((p) => p.family))].map((f) => db.family[f]);
  const rough = ['sgg', 'none', 'emd', 'ri'].includes(s.precision);
  const multi = list.filter((p) => p.siteList.length > 1).length;
  return (
    <aside className="detail" aria-label={`${s.company} 상세`}>
      <button className="close" onClick={onClose} aria-label="닫기">×</button>
      <p className="kind">{fams.map((f) => <span key={f.id}><Pin family={f} size={13} />{f.label}</span>)}</p>
      <h1>{s.company}</h1>
      <p className="addr">{s.address}</p>
      {s.lat ? (
        <div className="coord">
          <span>{coord(s)}</span>
          <button className="link" onClick={copy}>{copied ? '복사됨' : '좌표 복사'}</button>
        </div>
      ) : <p className="addr">좌표를 찾지 못했습니다</p>}
      <p className={rough ? 'flags-one' : 'note prec'}>위치: {precisionText(s)}{s.stack > 1 ? `. 같은 위치로 추정된 공장 ${s.stack}곳이 겹쳐 지도에서는 조금씩 떨어뜨려 표시합니다` : ''}</p>
      {s.lat && <div className="btns"><button onClick={() => onLocate(s)}>위치로 이동</button><button onClick={() => onRadius(s)}>반경 보기</button></div>}
      {multi > 0 && <p className="flags-one multi-note">이 공장의 제품 {multi}종은 <b>여러 공장을 묶어 하나의 값으로 인증</b>받았습니다. 제품을 누르면 함께 산정된 공장 목록이 나옵니다.</p>}

      <h2>인증 제품 {list.length}종{hidden > 0 && <button className="link sm" onClick={() => setAll(!all)}>{all ? '필터 적용' : `필터로 숨긴 ${hidden}종 보기`}</button>}</h2>
      {[...byGroup].map(([g, ps]) => (
        <section key={g} className="pgroup">
          <h3>{g} <span>{ps.length}종 · 탄소발자국 낮은 순</span></h3>
          <ul className="prods">{ps.map((p) => <ProductItem key={p.id} p={p} db={db} gl={gcm?.get(p.id)} siteId={s.id} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onSite={onSite} />)}</ul>
        </section>
      ))}
      <p className="note">탄소발자국은 인증서의 제품 단위(기능단위)당 값입니다. 포장 단위는 제품명의 무게로 1톤 기준 환산값을 함께 보여줍니다.</p>
    </aside>
  );
}

export const unitLabel = (u) => `kgCO₂e/${unitText(u)}`;

const webHref = (w) => (/^https?:\/\//i.test(w) ? w : /^www\./i.test(w) ? `http://${w}` : null);

/** 미인증 공장 상세: 환경성적표지 인증 목록에 없는 공장(미인증 업체 조사 자료) */
export function UncertDetail({ s, db, udb, onClose, onRadius, onLocate, onSite }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(`${s.lat}, ${s.lng}`); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 클립보드 권한 없음 */ } };
  const fams = [...new Set(s.items.map((it) => it.family))].map((x) => db.family[x]).filter(Boolean);
  const rough = ['sgg', 'none', 'emd', 'ri'].includes(s.precision);
  const certSites = (udb?.byCo.get(coKey(s.company)) || []).filter((x) => x.products?.length);
  const href = s.web && webHref(s.web);
  const contact = s.phone || s.fax || s.email || s.web;
  return (
    <aside className="detail udetail" aria-label={`${s.company} 상세`}>
      <button className="close" onClick={onClose} aria-label="닫기">×</button>
      <p className="kind"><em className="tag un">미인증 공장</em>{fams.map((x) => <span key={x.id}><URing family={x} />{x.label}</span>)}</p>
      <h1>{s.company}</h1>
      <p className="addr">{s.address || '등록공장 자료에 공장주소가 없습니다'}</p>
      {s.lat ? (
        <div className="coord">
          <span>{coord(s)}</span>
          <button className="link" onClick={copy}>{copied ? '복사됨' : '좌표 복사'}</button>
        </div>
      ) : <p className="addr">좌표를 찾지 못했습니다</p>}
      <p className={rough ? 'flags-one' : 'note prec'}>위치: {precisionText(s)}{s.geoSrc ? ` (${s.geoSrc})` : ''}{s.stack > 1 ? '. 같은 위치로 추정된 공장이 겹쳐 지도에서는 조금씩 떨어뜨려 표시합니다' : ''}</p>
      {s.lat && <div className="btns"><button onClick={() => onLocate(s)}>위치로 이동</button><button onClick={() => onRadius(s)}>반경 보기</button></div>}
      <p className="flags-one unote">환경성적표지 인증 목록에 없는 공장입니다. 전국등록공장현황(2025.12.31)의 생산품 문구로 찾은 조사 결과라 실제 생산·가동 여부는 확인이 필요합니다.</p>

      <h2>미인증 제품군 {s.items.length}개</h2>
      <ul className="uitems">{s.items.map((it) => (
        <li key={it.g}>
          <p className="uih"><URing family={db.family[it.family]} /><b>{it.label}</b><em className="ust" title={db.ustatus.find((x) => x.id === it.status)?.hint}>{it.statusLabel}</em></p>
          {it.product && <p><span className="dim">신고 생산품</span> {it.product}</p>}
          {it.note && <p className="note">{it.note}</p>}
        </li>
      ))}</ul>
      {s.otherEpd && <p className="uother"><span className="dim">이 회사의 EPD 인증 제품군</span> {s.otherEpd}</p>}
      {certSites.length > 0 && <div className="sitesin">
        <b>같은 회사의 인증 공장 {certSites.length}곳</b>
        <ol>{certSites.slice(0, 8).map((x) => <li key={x.id}><button className="link" onClick={() => onSite(x.id)}>{x.address}</button></li>)}</ol>
        {certSites.length > 8 && <p>외 {certSites.length - 8}곳</p>}
      </div>}

      <h2>연락처</h2>
      {contact ? <dl className="ucontact">
        {s.phone && <><dt>대표전화</dt><dd><a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}>{s.phone}</a></dd></>}
        {s.fax && <><dt>팩스</dt><dd>{s.fax}</dd></>}
        {s.email && <><dt>이메일</dt><dd><a href={`mailto:${s.email}`}>{s.email}</a></dd></>}
        {s.web && <><dt>홈페이지</dt><dd>{href ? <a href={href} target="_blank" rel="noopener noreferrer">{s.web}</a> : s.web}</dd></>}
      </dl> : <p className="note">공개된 연락처를 찾지 못했습니다{udb?.meta.online ? '(온라인판에는 협회·조합 목록에서 온 연락처를 넣지 않았습니다)' : ''}.</p>}
      {s.contactSrc && <p className="note">연락처 출처: {s.contactSrc}</p>}
      {s.assoc && <p className="note">협회·조합 회원 목록: {s.assoc}</p>}
      {s.complex && <p className="note">산업단지: {s.complex}</p>}
      <p className="note">자료: {udb?.meta.file || '미인증 업체 조사'} · 한국산업단지공단 전국등록공장현황(2025.12.31)과 협회·조합 회원 목록</p>
    </aside>
  );
}
