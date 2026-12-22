// 폐플라스틱 분류 기준 — 폐기물 코드, 공정(설비), 처리 방법.
// 원자료에는 '처리 방법' 컬럼이 없으므로 시설·장비명과 전문처리분야명에서 공정을 읽고,
// 공정 조합으로 처리 방법을 판정한다. 기준을 바꾸려면 이 파일만 고치면 된다.

/** 폐기물관리법 시행규칙 별표4의 플라스틱 관련 분류번호 → 재질 그룹 */
export const PLASTIC_CODES = {
  '51-03-00': ['폐합성고분자화합물(전체)', 'mixed'],
  '51-03-01': ['폐합성수지류(PVC 제외)', 'resin'],
  '51-03-03': ['폐PVC수지류', 'pvc'],
  '51-03-04': ['폐폴리우레탄폼류', 'foam'],
  '51-03-05': ['양식용 폐부자', 'marine'],
  '51-03-06': ['폐발포합성수지(스티로폼)', 'foam'],
  '51-03-07': ['플라스틱 폐포장재', 'packaging'],
  '51-03-08': ['폐어망', 'marine'],
  '51-03-99': ['그 밖의 폐합성고분자', 'mixed'],
  '91-06-00': ['생활계 폐합성고분자(전체)', 'household'],
  '91-06-01': ['생활계 폐합성수지(PVC 제외)', 'household'],
  '91-06-02': ['생활계 폐합성수지(PVC)', 'household'],
  '91-18-02': ['영농폐비닐', 'film'],
  '91-21-02': ['합성수지 컵', 'packaging'],
  '01-01-01': ['폐폴리에틸렌(PE, 지정)', 'designated'],
  '01-01-02': ['폐폴리프로필렌(PP, 지정)', 'designated'],
  '01-01-03': ['폐PVC(지정)', 'designated'],
  '01-01-04': ['폐PET(지정)', 'designated'],
  '01-01-05': ['폐페놀수지(지정)', 'designated'],
  '01-01-06': ['폐폴리우레탄(지정)', 'designated'],
  '01-01-08': ['폐폴리스티렌(PS, 지정)', 'designated'],
  '01-01-09': ['폐ABS수지(지정)', 'designated'],
  '01-01-99': ['그 밖의 폐합성고분자(지정)', 'designated'],
};

export const MATERIALS = [
  { id: 'resin', label: '일반 합성수지' },
  { id: 'pvc', label: 'PVC' },
  { id: 'foam', label: '발포·폼류' },
  { id: 'packaging', label: '포장재·컵' },
  { id: 'film', label: '영농폐비닐' },
  { id: 'marine', label: '어망·부자' },
  { id: 'household', label: '생활계' },
  { id: 'designated', label: '지정폐기물' },
  { id: 'mixed', label: '기타·혼합' },
];

/** 공정(설비) 사전. 순서는 공정 흐름 순서이며 화면 표시 순서로도 쓴다. */
export const PROCESSES = [
  { id: 'sort',     label: '선별',        re: /선별|분리|수작업/ },
  { id: 'strip',    label: '탈피·박피',   re: /탈피|박피/ },
  { id: 'shred',    label: '파쇄·분쇄',   re: /파쇄|분쇄|조쇄|분체|밀링/ },
  { id: 'cut',      label: '절단',        re: /절단|재단/ },
  { id: 'wash',     label: '세척·탈수·건조', re: /세척|세정|수세|탈수|건조/ },
  { id: 'compact',  label: '압축·감용',   re: /압축|감용|감융|감량|결속/ },
  { id: 'mix',      label: '혼합·배합',   re: /혼합|배합|혼련|교반/ },
  { id: 'melt',     label: '용융·압출',   re: /용융|용해|압출|펠렛|펠릿|펠레|잉고트|잉곳/ },
  { id: 'mold',     label: '성형',        re: /성형|사출|주조|제조시설/ },
  { id: 'pyrolysis',label: '열분해·유화', re: /열분해|유화|가스화|해중합/ },
  { id: 'chemical', label: '반응·정제',   re: /반응|정제|추출|여과|증류/ },
  { id: 'srf',      label: '고형연료화',  re: /고형연료|연료화|SRF|RPF|고형화/i },
  { id: 'energy',   label: '소각열회수',  re: /열회수|소각|보일러/ },
];

/** 처리 방법. 위에서부터 먼저 맞는 것이 '주 처리 방법'이 된다(더 전환도가 높은 공정 우선). */
export const METHODS = [
  { id: 'chemical',   label: '화학적 재활용', color: '#4a3aa7', desc: '열분해·유화 등으로 원료나 연료유로 되돌림' },
  { id: 'energy',     label: '에너지 회수',   color: '#e34948', desc: '고형연료(SRF) 제조 또는 소각열 회수' },
  { id: 'recovery',   label: '정제·회수',     color: '#eda100', desc: '반응·정제·추출로 유가물을 회수' },
  { id: 'mechanical', label: '물질 재활용',   color: '#2a78d6', desc: '용융·압출·성형으로 재생원료나 제품 생산' },
  { id: 'pre',        label: '중간 가공',     color: '#1baf7a', desc: '선별·파쇄·압축 등 재활용 전 단계 가공' },
];

/** 설비로 볼 수 없는 값: 차량·일반명사·업종명만 적힌 경우 */
const VEHICLE = /차량|트럭|덤프|암롤|집게차|카고|롤박스|지게차|운반|수집|굴삭기|굴착기|로우더|로더/;
/** 플라스틱과 무관한 공정만 있을 때 식별용 */
const NON_PLASTIC = /퇴비|사료|발효|부숙|증자|소성|매립/;
const METAL_NAME = /골드|금속|메탈|귀금|비철|금은|금거래|백금|실버|제련|동산업|구리/;

export function parseProcesses(equipment, special) {
  const eq = (equipment || '').replace(/\s+/g, ' ');
  // '파쇄차량' 같은 차량 표기는 공정으로 읽지 않는다.
  const cleaned = eq.replace(/[가-힣·]*(차량|트럭)[^+,]*/g, ' ');
  const hit = new Map();
  for (const p of PROCESSES) {
    if (p.re.test(cleaned)) hit.set(p.id, 'equipment');
  }
  // 전문처리분야명은 설비에서 공정을 읽지 못했을 때만 근거로 쓴다(열분해는 예외로 항상 반영).
  for (const p of PROCESSES) {
    if (hit.has(p.id) || !p.re.test(special || '')) continue;
    if (!hit.size || p.id === 'pyrolysis' || ![...hit.values()].includes('equipment')) hit.set(p.id, 'special');
  }
  // '소각열회수'의 '회수'나 '파쇄 및 분리'처럼 부분 문자열이 겹치는 경우 보정
  if (hit.get('sort') === 'equipment' && /유수분리|기름분리/.test(cleaned) && !/선별/.test(cleaned)) hit.delete('sort');
  return hit;
}

export function methodsOf(proc) {
  const has = (...ids) => ids.some((i) => proc.has(i));
  const out = [];
  if (has('pyrolysis')) out.push('chemical');
  if (has('srf', 'energy')) out.push('energy');
  if (has('chemical')) out.push('recovery');
  if (has('melt', 'mold')) out.push('mechanical');
  if (!out.length && has('sort', 'strip', 'shred', 'cut', 'wash', 'compact', 'mix')) out.push('pre');
  return out;
}

/** 제외 사유: 설비·처리방법이 없는 업체를 걸러내는 핵심 판정. 통과하면 null */
export function exclusionReason(equipment, special, proc) {
  if (proc.size) return null;
  const eq = (equipment || '').trim();
  const sp = (special || '').trim();
  if (!eq && (!sp || sp === '기타')) return 'no_equipment';
  if (VEHICLE.test(eq)) return 'vehicle_only';
  if (NON_PLASTIC.test(eq)) return 'non_plastic_process';
  return 'unidentified';
}
export const EXCLUSION_LABELS = {
  no_equipment: '설비·처리방법 미기재',
  vehicle_only: '차량만 기재',
  non_plastic_process: '플라스틱 외 공정만 기재',
  unidentified: '공정을 알 수 없는 표기',
};

/** 설비명에 적힌 마력/kW를 공정별 설치동력(kW)으로 환산. 예: '파쇄시설 430HP*1, 분쇄 50HP*2' */
export function parsePower(equipment) {
  const out = {};
  let total = 0;
  if (!equipment || !/\d\s*(HP|KW|마력)/i.test(equipment)) return { total: 0, byProcess: out };
  const re = /([가-힣·()\s]*)\s*(\d{1,4}(?:,\d{3})*(?:\.\d+)?)\s*(HP|KW|마력)\s*(?:[*xX×]\s*(\d+))?/gi;
  let m, current = null;
  while ((m = re.exec(equipment))) {
    const label = m[1].replace(/\s/g, '');
    const p = label && PROCESSES.find((x) => x.re.test(label));
    if (p) current = p.id;
    else if (label) current = 'etc';
    const kw = parseFloat(m[2].replace(/,/g, '')) * (/kw/i.test(m[3]) ? 1 : 0.7457) * (m[4] ? +m[4] : 1);
    if (!isFinite(kw)) continue;
    const key = current || 'etc';
    out[key] = +((out[key] || 0) + kw).toFixed(1);
    total += kw;
  }
  return { total: +total.toFixed(1), byProcess: out };
}

/** 귀금속·비철 회수 업체로 보이는지(51-03-01로 등록돼 있으나 플라스틱이 목적이 아닌 곳) */
export function looksLikeMetalRecovery(name, proc) {
  return proc.has('chemical') ? METAL_NAME.test(name) || !(proc.has('mold') || proc.has('compact')) : false;
}

export const SIDO = ['서울','부산','대구','인천','광주','대전','울산','세종','경기','강원','충북','충남','전북','전남','경북','경남','제주'];
const SIDO_RULES = [
  [/^서울/, '서울'], [/^부산/, '부산'], [/^대구/, '대구'], [/^인천/, '인천'], [/^대전/, '대전'], [/^울산/, '울산'], [/^세종/, '세종'],
  [/^경기/, '경기'], [/^강원/, '강원'], [/^(충청북도|충북)/, '충북'], [/^(충청남도|충남)/, '충남'],
  [/^(전라북도|전북)/, '전북'], [/^(전라남도|전남)/, '전남'], [/^(경상북도|경북)/, '경북'], [/^(경상남도|경남)/, '경남'], [/^제주/, '제주'],
  [/^광주광역시/, '광주'], [/^광주(시)?\s/, '광주'],
];
export function sidoOf(...sources) {
  for (const s of sources) for (const [re, v] of SIDO_RULES) if (s && re.test(s.trim())) return v;
  return '기타';
}
export function sigunguOf(addr) {
  const p = (addr || '').trim().split(/\s+/);
  if (p.length < 2 || /^세종/.test(p[0])) return p[0] && /^세종/.test(p[0]) ? '세종시' : '';
  if (p[2] && /시$/.test(p[1]) && /[구군]$/.test(p[2])) return `${p[1]} ${p[2]}`;
  return /[시군구]$/.test(p[1]) ? p[1] : '';
}
