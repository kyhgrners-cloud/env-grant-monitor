// 건설자재 분류 기준. 분류를 바꿀 때는 이 파일만 고친다(test/taxonomy.test.mjs로 확인).
// 원자료의 '제품군'은 생산재·비내구재 같은 큰 구분뿐이라, 인증제품명(과 일부 기업명)으로 건설자재 제품군을 정한다.

/**
 * 제품군 분류: 지도 핀(PNG 아이콘 web/public/img/pins/*.png)과 색. 색은 데이터시각화 기준 팔레트 8색을 이 순서대로 쓴다.
 * 레디믹스트 콘크리트·아스팔트 콘크리트·기초시멘트는 사용자가 따로 보이게 하자고 정했다(2026-11-29).
 */
export const FAMILIES = [
  { id: 'remicon', label: '레디믹스트 콘크리트', short: '레미콘', color: '#2a78d6', icon: 'remicon' },
  { id: 'ascon', label: '아스팔트 콘크리트', short: '아스콘', color: '#eb6834', icon: 'ascon' },
  { id: 'cement', label: '기초시멘트', short: '기초시멘트', color: '#1baf7a', icon: 'cement' },
  { id: 'mortar', label: '모르타르·골재·부원료', short: '모르타르·골재', color: '#eda100', icon: 'mortar' },
  { id: 'precast', label: '프리캐스트·파일·블록', short: 'PC·파일·블록', color: '#e87ba4', icon: 'precast' },
  { id: 'steel', label: '강재', short: '강재', color: '#008300', icon: 'steel' },
  { id: 'insulation', label: '단열재', short: '단열재', color: '#6250d6', icon: 'insulation' },
  { id: 'finish', label: '마감재·기타', short: '마감재', color: '#e34948', icon: 'finish' },
];

const N = '(?![가-힣A-Za-z])'; // 단어 끝
/**
 * 제품군. 위에서부터 차례로 검사해 처음 맞는 것을 쓴다.
 * re: 인증제품명, co: 기업명(제품명만으로 알 수 없을 때), not: 제외할 제품명
 */
export const GROUPS = [
  { id: 'remicon', family: 'remicon', label: '레디믹스트 콘크리트', re: /레디\s*믹스트|레미콘/ },
  { id: 'ascon', family: 'ascon', label: '아스팔트 콘크리트', re: /아스팔트\s*콘크리트|아스콘/ },
  // 기초시멘트: 모르타르(시멘트가 들어간 이름)를 먼저 걸러낸 뒤 원료별로 나눈다. 혼합시멘트를 플라이애시보다 먼저 본다.
  { id: 'mortar', family: 'mortar', label: '모르타르·레미탈', re: /모르타르|몰탈|레미탈|미장용|타일\s*접착|그라우트|셀프\s*레벨링|떠붙임|믹스탈|줄눈|바닥재용\s*파우[다더]|Megalite/i },
  { id: 'opc', family: 'cement', label: '포틀랜드시멘트', re: /포틀랜드/ },
  { id: 'slag', family: 'cement', label: '고로슬래그시멘트', re: /고로\s*슬래그\s*시멘트|포스멘트/ },
  { id: 'blend', family: 'cement', label: '기타 혼합시멘트', re: /플라이\s*애시\s*시멘트|혼합\s*시멘트|저발열|기포\s*시멘트/ },
  { id: 'ggbs', family: 'cement', label: '고로슬래그미분말', re: /슬래그\s*미분말/ },
  { id: 'fa', family: 'cement', label: '플라이애시(정제회)', re: /정제회|플라이\s*애시/ },
  { id: 'subsidiary', family: 'mortar', label: '고화재·부원료', re: /고화재|탈황석고|혼화재|혼화제/ },
  { id: 'blend2', family: 'cement', label: '기타 혼합시멘트', re: /시멘트|클링커/, not: /시멘트\s*OA|무기질\s*시멘트/, alias: 'blend' },
  { id: 'aggregate', family: 'mortar', label: '골재·모래', re: /골재|세척사|규사|모래|쇄석|자갈|^석분$|^토사$/ },

  { id: 'pc_arch', family: 'precast', label: '건축용 PC', re: /건축용\s*PC|^PC\s*-\s*(벽체|기둥|슬래브|슬라브|거더|빔|HCS)/i },
  { id: 'pc_civil', family: 'precast', label: '토목용 PC', re: /토목용\s*PC|암거|맨홀|옹벽|측구|흄관|프리캐스트|PSC\s*빔|U형\s*수로|L형\s*측구|박스\s*컬버트|벤치\s*플룸|배수로관|수로관(?!\s*덮개)/ },
  { id: 'phc', family: 'precast', label: 'PHC 파일', re: /PHC/i },
  { id: 'block', family: 'precast', label: '블록·포장재·ALC', re: /블록|블럭|벽돌|경량\s*기포|ALC|네오스톤|인터로킹|페이브|PAVE|그랜드락|투수\s*폴리콘/i, co: /동산콘크리트/ },

  { id: 'rebar', family: 'steel', label: '철근·용접철망', re: /철근|이형\s*봉강|Rebar|용접\s*철망/i },
  { id: 'deck', family: 'steel', label: '데크플레이트', re: /데크(?!시트)|DECK/i, not: /데코/ },
  { id: 'strand', family: 'steel', label: 'PC강선·보강재', re: /PC\s*(Strand|Wire|강선|강연선)|강연선|Rock\s*bolt|록\s*볼트|강섬유|격자\s*지보/i },
  { id: 'steel', family: 'steel', label: '강판·강관·형강', re: /형강|H\s*빔|강관|강판|후판|Luxteel|컬러\s*강|PosMAC|^HGI$|^선재$|평강|각강|I-BAR|승강기\s*레일|^소부재$/i, co: /한국특강/ },

  { id: 'insulation', family: 'insulation', label: '단열재', re: new RegExp(`단열|보온판|보온재|그라스울|글라스울|미네랄울|아이소핑크|진공|수발포|PF\\s*(보드|board)|(EPS|XPS|PUR|PIR)${N}|네오보드|NF\\s*(BOARD|보드)|PF\\s*B[OA]{2}RD|하이퍼보드|HP\\s*보드|테크보드|EG보드|세이프보드|SNC\\s*보드|엑실드|BESTY|SPF\\s*보드|따사미`, 'i') },

  { id: 'access', family: 'finish', label: '이중바닥재(OA)', re: /(600|500)\s*[xX×]\s*(600|500)|\d{3}\s*[xX×]\s*\d{3}\s*[xX×]\s*\d{2}(\.\d)?\s*T\s*[,\s]*S{0,2}P?형|S{0,2}P형|R\d?형|ACC\)/ },
  { id: 'gypsum', family: 'finish', label: '석고보드·천장재', re: /석고\s*보드|석고\s*본드|집본드|집텍스|시트락|마이톤|시스톤|천장/ },
  { id: 'floor', family: 'finish', label: '바닥재', co: /멜텍|코리아팀버|구정마루|동화기업|이건산업|녹수|포보코리아/, re: /마루|차음|데코\s*타일|루즈레이|Dryback|장판|바닥재|카페트|카펫|VCT|Floor|플로어|LVT|UNIDECO|O\.?A\s*TILE|보금자리|소리잠|소리지움|마제스타|교육용\s*시트|스포츠용\s*시트|엑스컴포트|시니어\s*\[|골드\s*타일|디럭스\s*타일|바이오\s*타일|대전방지\s*타일|센스타일|센스빌|큐리브|큐브|큐피트|참다움|디엔메종|퍼스쿨|휴안|오리진\s*\[|스페이스\s*\[/i },
  { id: 'wall', family: 'finish', label: '벽지·인테리어필름', re: /벽지|Wallcovering|인테리어\s*필름|데코\s*시트|데코레이션\s*시트|보닥|글로시아/i, co: /벽지|케이에스더블유/ },
  { id: 'tile', family: 'finish', label: '타일·석재', re: /타일|자기질|도기질|칸스톤|하넥스|STONTECH|ORIGINES|석재\s*패널/i },
  { id: 'window', family: 'finish', label: '창호 프로파일', re: /창호|Window\s*Profile|(백색|칼라|컬러|래핑|랩핑)\s*프로파일/i },
  { id: 'sealant', family: 'finish', label: '실란트', re: /실란트|카트리지|소시지|씰\s*\d|에코씰|다우실|그린실|TREMglaze|주제\s*[(\[]|경화제\s*\(|Part\s*[AB]\s*\[/i },
  { id: 'paint', family: 'finish', label: '도료·방수재', re: /페인트|도료|에포코트|라이닝|방수제|도막|수성\s*외부|유성\s*외부|Leakblok/i },
  { id: 'wood', family: 'finish', label: '목질보드(MDF·PB)', re: /MDF|SPB|파티클\s*보드|합판|OSB|섬유판/i },
  { id: 'pipe', family: 'finish', label: '배관재', re: /파이프|이음관|상수도관|하수관|횡주관|배관|소켓|저소음관|방음관/ },
  { id: 'etc', family: 'finish', label: '기타 건설자재', re: /도로\s*안내\s*표지판|인공\s*토양|이든소일|코너\s*비드|스크린\s*파티션|공동구\s*뚜껑|베이스\s*패널|집수정|수로관\s*덮개|건물일체형\s*태양광|안전\s*바체어|엠보앵글|인조\s*잔디|아스팔트\s*섬유\s*보강재|Ultrabond/i, co: /현대큐비클/ },
];

/**
 * 미인증 공장 조사(조사/건설자재_EPD_미인증업체_조사_*.xlsx)의 제품군. 2026-11-30 사용자 요청으로 지도에 넣었다.
 * src: 엑셀 '제품군' 열의 이름. part A = 인증 사례가 있는 제품군(epd: 대응하는 위 GROUPS id, 제품군 상세 필터에 쓴다),
 * part B = 인증 사례가 없는 제품군(제품군 상세에 따로 생긴다).
 */
export const UNCERT_GROUPS = [
  { id: 'remicon', part: 'A', family: 'remicon', label: '레디믹스트 콘크리트', epd: ['remicon'], src: '레디믹스트 콘크리트(레미콘)' },
  { id: 'ascon', part: 'A', family: 'ascon', label: '아스팔트 콘크리트', epd: ['ascon'], src: '아스팔트 콘크리트(아스콘)' },
  { id: 'cement', part: 'A', family: 'cement', label: '기초시멘트(종류 미상)', epd: ['opc', 'slag', 'blend'], src: '기초시멘트(포틀랜드·슬래그·혼합)' },
  { id: 'ggbs', part: 'A', family: 'cement', label: '고로슬래그미분말·플라이애시', epd: ['ggbs', 'fa'], src: '고로슬래그미분말·플라이애시' },
  { id: 'mortar', part: 'A', family: 'mortar', label: '모르타르·레미탈', epd: ['mortar'], src: '모르타르·레미탈' },
  { id: 'aggregate', part: 'A', family: 'mortar', label: '골재·모래', epd: ['aggregate'], src: '골재·모래(쇄석·순환골재)' },
  { id: 'pc_arch', part: 'A', family: 'precast', label: '건축용 PC', epd: ['pc_arch'], src: '건축용 PC' },
  { id: 'pc_civil', part: 'A', family: 'precast', label: '토목용 PC', epd: ['pc_civil'], src: '토목용 PC(흄관·맨홀·암거·옹벽 등)' },
  { id: 'phc', part: 'A', family: 'precast', label: 'PHC 파일', epd: ['phc'], src: 'PHC 파일(콘크리트 말뚝)' },
  { id: 'block', part: 'A', family: 'precast', label: '블록·포장재·ALC', epd: ['block'], src: '콘크리트 블록·벽돌·보도블록·ALC' },
  { id: 'rebar', part: 'A', family: 'steel', label: '철근·용접철망', epd: ['rebar'], src: '철근·용접철망' },
  { id: 'steel', part: 'A', family: 'steel', label: '강판·강관·형강', epd: ['steel'], src: '형강·강관·강판(구조용 강재)' },
  { id: 'deck', part: 'A', family: 'steel', label: '데크플레이트', epd: ['deck'], src: '데크플레이트' },
  { id: 'strand', part: 'A', family: 'steel', label: 'PC강선·보강재', epd: ['strand'], src: 'PC강선·강연선·록볼트·강섬유' },
  { id: 'insulation', part: 'A', family: 'insulation', label: '단열재', epd: ['insulation'], src: '단열재(EPS·XPS·PUR·PF·그라스울, 샌드위치패널 포함)' },
  { id: 'gypsum', part: 'A', family: 'finish', label: '석고보드·천장재', epd: ['gypsum'], src: '석고보드·천장재' },
  { id: 'floor', part: 'A', family: 'finish', label: '바닥재', epd: ['floor'], src: '바닥재(마루·장판·데코타일)' },
  { id: 'wall', part: 'A', family: 'finish', label: '벽지·인테리어필름', epd: ['wall'], src: '벽지·인테리어필름' },
  { id: 'tile', part: 'A', family: 'finish', label: '타일', epd: ['tile'], src: '타일(자기질·도기질)' },
  { id: 'window', part: 'A', family: 'finish', label: '창호 프로파일(PVC)', epd: ['window'], src: 'PVC 창호·창호 프로파일' },
  { id: 'sealant', part: 'A', family: 'finish', label: '실란트', epd: ['sealant'], src: '실란트' },
  { id: 'paint', part: 'A', family: 'finish', label: '도료·방수재', epd: ['paint'], src: '도료·도막방수재' },
  { id: 'wood', part: 'A', family: 'finish', label: '목질보드(MDF·PB)', epd: ['wood'], src: '목질보드(MDF·PB)' },
  { id: 'pipe', part: 'A', family: 'finish', label: '배관재(플라스틱)', epd: ['pipe'], src: '플라스틱 배관재(PVC·PE 관)' },
  { id: 'access', part: 'A', family: 'finish', label: '이중바닥재(OA)', epd: ['access'], src: '이중바닥재(OA·액세스플로어)' },
  { id: 'admixture', part: 'B', family: 'mortar', label: '화학혼화제', src: '콘크리트용 화학혼화제' },
  { id: 'asphalt', part: 'B', family: 'ascon', label: '석유 아스팔트', src: '석유 아스팔트·개질아스팔트(포장용 바인더)' },
  { id: 'claybrick', part: 'B', family: 'precast', label: '점토벽돌·기와', src: '점토벽돌·기와' },
  { id: 'steelstr', part: 'B', family: 'steel', label: '철골 구조물', src: '철골 구조물(건축·교량 철골)' },
  { id: 'metalwin', part: 'B', family: 'finish', label: '금속 창호·문', src: '금속 창호·문(알루미늄 새시·방화문·셔터)' },
  { id: 'glass', part: 'B', family: 'finish', label: '판유리·가공유리', src: '판유리·건축용 가공유리(강화·복층·접합)' },
  { id: 'timber', part: 'B', family: 'finish', label: '목재·합판', src: '목재·합판(제재목·방부목·구조용 집성재)' },
  { id: 'castpipe', part: 'B', family: 'finish', label: '주철관·관이음', src: '주철관·관이음·주철 맨홀뚜껑' },
  { id: 'stone', part: 'B', family: 'finish', label: '석재', src: '석재(건설용 석제품·판석·경계석)' },
  { id: 'roofing', part: 'B', family: 'finish', label: '방수시트·슁글', src: '방수시트·아스팔트 슁글(아스팔트 성형제품)' },
];
/** 미인증 조사의 상태(엑셀 '상태' 열) → 화면 이름 */
export const UNCERT_STATUS = [
  { id: '미인증 기업', label: '미인증 기업', hint: '이 제품군으로 인증받은 적이 없는 회사의 공장' },
  { id: '인증 기업의 미인증 공장', label: '인증 기업의 다른 공장', hint: '같은 제품군 인증이 있는 회사의, 인증에 포함되지 않은 공장' },
  { id: '해당 제품군 인증 사례 없음', label: '인증 없는 제품군', hint: '아직 환경성적표지 인증이 하나도 없는 제품군(10종)' },
];

/** 건설자재가 아닌 생산재(화학 원료, 전자부품, 종이, 에너지 등)를 걸러내는 명시 목록 */
const NOT_CONSTRUCTION = /\bTPA\b|Epichlorohydrin|가성소다|염소|폴리실리콘|NAND|DRAM|MLCC|Camera\s*Module|오링|패킹|교과서지|아트지|백상|전력|열\s*및\s*전기|열에너지|액체\s*(산소|아르곤|질소)|폐합성수지|칼라우드칩|잉크|부동액|전기\s*강판/i;

/** 단열재 세부 유형 */
export function insulationType(name) {
  const s = name || '';
  if (/진공/.test(s)) return '진공단열재';
  if (/그라스울|글라스울/.test(s)) return '그라스울';
  if (/미네랄울/.test(s)) return '미네랄울';
  if (/XPS|압출|아이소핑크/i.test(s)) return 'XPS';
  if (/EPS|비드법|네오보드|BESTY/i.test(s)) return 'EPS';
  if (/(?<![A-Z])PF(?![A-Z])|페놀/i.test(s)) return 'PF';
  if (/PUR|PIR|우레탄|테크보드|EG보드|세이프보드|따사미\s*보드|NF\s*(보드|BOARD)|HP\s*보드|SNC|엑실드|수발포/i.test(s)) return 'PUR·PIR';
  return '기타';
}

/**
 * 제품명 → 제품군 id (건설자재가 아니면 null)
 * @param group 원자료의 제품군(생산재 등). 생산재가 아니면 건설자재로 보지 않는다.
 */
export function classify(product, company = '', group = '생산재') {
  if (group && group !== '생산재') return null;
  const p = (product || '').replace(/\s+/g, ' ').trim();
  if (!p || NOT_CONSTRUCTION.test(p)) return null;
  for (const g of GROUPS) {
    if (g.not && g.not.test(p)) continue;
    if (g.re.test(p) || (g.co && g.co.test(company))) return g.alias || g.id;
  }
  return null;
}

/** 제품명에서 비교에 쓸 규격을 뽑는다 */
export function specOf(groupId, product) {
  const p = (product || '').replace(/\s+/g, ' ');
  if (groupId === 'remicon') {
    // 레디믹스트 콘크리트[25-24(80,120,150),수도권] → 굵은골재 최대치수 25, 호칭강도 24, 슬럼프 목록
    // 표기가 제각각이다: 25-24-150, 25-24(80,120), 25-21-(80,120), 25-35,(120,150)
    const m = p.match(/(\d{2})\s*-\s*(\d{2,3})(?:\s*-\s*(\d{2,3})(?!\d))?(?:\s*[-,]?\s*\(([\d,\s]+)\)?)?/);
    const region = p.match(/(수도권|경상도|충청도|전라도|제주도|강원도)/)?.[1] || '';
    if (m) {
      const slump = (m[3] || m[4] || '').split(/[,\s]+/).filter(Boolean).map(Number);
      return { strength: +m[2], agg: +m[1], slump, region, label: `${m[2]} MPa` };
    }
    return { region, label: '' };
  }
  if (groupId === 'ascon') {
    const layer = /표층|WC/.test(p) ? '표층용' : /중간층|MC|BC/.test(p) ? '중간층용' : /기층|BB/.test(p) ? '기층용' : '';
    const kind = /순환/.test(p) ? '순환' : /중온|저탄소/.test(p) ? '중온' : '일반';
    return { label: [kind, layer].filter(Boolean).join(' · '), layer, kind };
  }
  if (groupId === 'insulation') return { label: insulationType(p), kind: insulationType(p) };
  const mpa = p.match(/(\d{2,3}(?:\.\d)?)\s*MPa/i);
  if (mpa) return { strength: +mpa[1], label: `${mpa[1]} MPa` };
  return { label: '' };
}

/** 탄소발자국 단위 정리: kgCO2e/m3, kgCO2/㎥ … → { unit: 'm³', mass: 'ton' 환산 계수 } */
const DENOM = [
  [/^(m3|㎥|m³)$/i, 'm³'], [/^(m2|㎡|m²)$/i, 'm²'], [/^(kg|㎏)$/i, 'kg'], [/^(ton|t|톤)$/i, 'ton'], [/^m$/i, 'm'],
  [/^(개|ea)$/i, '개'], [/^포대$/, '포대'], [/^(L|ℓ)$/i, 'L'], [/^box$/i, 'box'], [/^set$/i, 'set'],
];
export function unitOf(raw) {
  const s = String(raw || '').replace(/\s+/g, '');
  const m = s.match(/^(kg\s*CO2(?:e|-eq)?|kg\w*?)\/(.+)$/i);
  if (!m) return { unit: s || '', base: s || '', scale: 1, gas: '' };
  const d = m[2];
  const hit = DENOM.find(([re]) => re.test(d));
  const unit = hit ? hit[1] : d;
  // 질량 단위는 비교를 위해 ton 기준으로 맞춘다(kg × 1000)
  if (unit === 'kg') return { unit: 'ton', base: 'kg', scale: 1000, gas: m[1] };
  return { unit, base: unit, scale: 1, gas: m[1] };
}

export const SIDO = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
export const SIDO_FULL = { 서울: '서울특별시', 부산: '부산광역시', 대구: '대구광역시', 인천: '인천광역시', 광주: '광주광역시', 대전: '대전광역시', 울산: '울산광역시', 세종: '세종특별자치시', 경기: '경기도', 강원: '강원특별자치도', 충북: '충청북도', 충남: '충청남도', 전북: '전북특별자치도', 전남: '전라남도', 경북: '경상북도', 경남: '경상남도', 제주: '제주특별자치도' };
const SIDO_RULES = [
  [/^서울/, '서울'], [/^부산/, '부산'], [/^대구/, '대구'], [/^인천/, '인천'], [/^대전/, '대전'], [/^울산/, '울산'], [/^세종/, '세종'],
  [/^경기/, '경기'], [/^강원/, '강원'], [/^(충청북도|충북)/, '충북'], [/^(충청남도|충남)/, '충남'],
  [/^(전라북도|전북)/, '전북'], [/^(전라남도|전남)/, '전남'], [/^(경상북도|경북)/, '경북'], [/^(경상남도|경남)/, '경남'], [/^제주/, '제주'],
  [/^광주광역시/, '광주'], [/^전남광주/, '광주'],
];
/** 주소 앞머리로 시도를 정한다. 시도가 빠진 주소('아산시 염치읍 …')는 시군구 이름으로 추정한다 */
export function sidoOf(addr) {
  const s = (addr || '').trim();
  for (const [re, v] of SIDO_RULES) if (re.test(s)) return v;
  if (/^광주(시)?\s/.test(s)) return /^광주시\s/.test(s) ? '경기' : '광주';
  const first = s.split(/\s+/)[0];
  return SGG_SIDO[first] || '';
}
export function sigunguOf(addr) {
  const p = (addr || '').trim().split(/\s+/);
  if (/^세종/.test(p[0])) return '세종시';
  const i = sidoOf(addr) && !SGG_SIDO[p[0]] ? 1 : 0;
  const a = p[i] || '', b = p[i + 1] || '';
  if (!/[시군구]$/.test(a)) return '';
  return /시$/.test(a) && /구$/.test(b) ? `${a} ${b}` : a;
}

// 시도 없이 시군구로 시작하는 주소를 위한 표(전국에서 이름이 하나뿐인 시·군만)
const SGG_SIDO = Object.fromEntries([
  ['경기', '수원시 성남시 의정부시 안양시 부천시 광명시 평택시 동두천시 안산시 고양시 과천시 구리시 남양주시 오산시 시흥시 군포시 의왕시 하남시 용인시 파주시 이천시 안성시 김포시 화성시 양주시 포천시 여주시 연천군 가평군 양평군 여주군'],
  ['강원', '춘천시 원주시 강릉시 동해시 태백시 속초시 삼척시 홍천군 횡성군 영월군 평창군 정선군 철원군 화천군 양구군 인제군 양양군'],
  ['충북', '청주시 충주시 제천시 보은군 옥천군 영동군 증평군 진천군 괴산군 음성군 단양군'],
  ['충남', '천안시 공주시 보령시 아산시 서산시 논산시 계룡시 당진시 금산군 부여군 서천군 청양군 홍성군 예산군 태안군'],
  ['전북', '전주시 군산시 익산시 정읍시 남원시 김제시 완주군 진안군 무주군 장수군 임실군 순창군 부안군'],
  ['전남', '목포시 여수시 순천시 나주시 광양시 담양군 곡성군 구례군 보성군 화순군 장흥군 강진군 해남군 영암군 무안군 함평군 영광군 장성군 완도군 진도군 신안군'],
  ['경북', '포항시 경주시 김천시 안동시 구미시 영주시 영천시 상주시 문경시 경산시 의성군 청송군 영양군 영덕군 청도군 성주군 칠곡군 예천군 봉화군 울진군 울릉군'],
  ['경남', '창원시 진주시 통영시 사천시 김해시 밀양시 거제시 양산시 의령군 함안군 창녕군 남해군 하동군 산청군 함양군 거창군 합천군'],
  ['제주', '제주시 서귀포시'],
].flatMap(([s, l]) => l.split(' ').map((x) => [x, s])));
