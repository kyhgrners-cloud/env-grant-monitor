/* 골재 LCA 맵에서 가져온 지도 공통 모듈 (MapLibre + OpenFreeMap).
   한글 라벨, 차분한 색, 시도/시군구 행정경계를 적용한다. */

const MAP_COLORS = { land: "#FBFEFE", green: "#E3F3EF", water: "#BFE3EA", line: "#07435B" };
const KOREA_BOUNDS = [[125.4, 33.0], [130.2, 38.75]];
const MAX_BOUNDS = [[121.5, 31.2], [134.5, 40.2]];
const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const FALLBACK_STYLE = {
  version: 8, sources: {}, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  layers: [{ id: "background", type: "background", paint: { "background-color": MAP_COLORS.water } }],
};
const KO_LABEL = ["coalesce", ["get", "name:ko"], ["get", "name:nonlatin"], ["get", "name"]];

/* 17개 시도 대표 좌표 (공고 지역 마커용) */
const REGIONS = {
  "서울": [126.99, 37.56], "부산": [129.07, 35.18], "대구": [128.60, 35.87],
  "인천": [126.70, 37.46], "광주": [126.85, 35.16], "대전": [127.38, 36.35],
  "울산": [129.31, 35.54], "세종": [127.28, 36.48], "경기": [127.18, 37.44],
  "강원": [128.20, 37.75], "충북": [127.70, 36.80], "충남": [126.80, 36.50],
  "전북": [127.15, 35.72], "전남": [126.90, 34.90], "경북": [128.90, 36.35],
  "경남": [128.25, 35.40], "제주": [126.55, 33.38],
};
const REGION_ALIAS = {
  "서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천",
  "광주광역시": "광주", "대전광역시": "대전", "울산광역시": "울산", "세종특별자치시": "세종",
  "경기도": "경기", "강원특별자치도": "강원", "강원도": "강원", "충청북도": "충북",
  "충청남도": "충남", "전북특별자치도": "전북", "전라북도": "전북", "전라남도": "전남",
  "경상북도": "경북", "경상남도": "경남", "제주특별자치도": "제주", "제주도": "제주",
  "전남광주": "전남", "충청": "충남",
};

/** 공고에서 지역을 추정한다: [충남] 제목 접두사 → 기관명 → 없음(전국) */
function regionOfAnnouncement(a) {
  const m = (a.title || "").match(/^\[(.+?)\]/);
  if (m) {
    const raw = m[1].trim();
    if (REGIONS[raw]) return raw;
    if (REGION_ALIAS[raw]) return REGION_ALIAS[raw];
    for (const k of Object.keys(REGIONS)) if (raw.startsWith(k)) return k;
    for (const k of Object.keys(REGION_ALIAS)) if (raw.startsWith(k)) return REGION_ALIAS[k];
  }
  const org = a.organization || "";
  for (const [full, short] of Object.entries(REGION_ALIAS)) if (org.includes(full)) return short;
  for (const k of Object.keys(REGIONS)) if (org.startsWith(k)) return k;
  return null; // 전국/미상
}

/** OpenFreeMap 스타일을 한글 라벨·차분한 색으로 다듬는다 (골재 LCA 맵과 동일) */
async function loadMapStyle() {
  try {
    const s = await (await fetch(STYLE_URL, { signal: AbortSignal.timeout(8000) })).json();
    s.layers = s.layers
      .filter((l) => !/shield|label_country|boundary_disputed|^poi/.test(l.id))
      .map((l) => {
        if (l.type === "symbol" && l.layout?.["text-field"] &&
            /name/.test(JSON.stringify(l.layout["text-field"])))
          l = { ...l, layout: { ...l.layout, "text-field": KO_LABEL } };
        const paint = { ...l.paint };
        if (l.id === "water") paint["fill-color"] = MAP_COLORS.water;
        if (l.id === "background") paint["background-color"] = MAP_COLORS.land;
        if (l.id === "park" || l.id === "landcover_wood") {
          paint["fill-color"] = MAP_COLORS.green; paint["fill-opacity"] = 0.8;
        }
        return { ...l, paint };
      });
    return { style: s, online: true };
  } catch { return { style: FALLBACK_STYLE, online: false }; }
}

/** 지도를 만들고 행정경계를 얹는다. onReady(map)는 경계까지 준비된 뒤 호출 */
async function createKoreaMap(containerId, onReady) {
  const { style, online } = await loadMapStyle();
  const map = new maplibregl.Map({
    container: containerId, style, bounds: KOREA_BOUNDS,
    fitBoundsOptions: { padding: 30 }, maxBounds: MAX_BOUNDS,
    minZoom: 5, maxZoom: 18, attributionControl: false,
    dragRotate: false, pitchWithRotate: false, touchPitch: false,
    localIdeographFontFamily: "'Pretendard', 'Malgun Gothic', sans-serif",
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 110 }), "bottom-left");
  map.addControl(new maplibregl.AttributionControl(
    { compact: true, customAttribution: "행정경계 통계청(KOSTAT)" }), "bottom-left");
  if (!online) console.warn("배경지도 서버 연결 실패: 행정경계만 표시");

  map.on("load", async () => {
    try {
      const [sido, sgg] = await Promise.all([
        fetch("geo/sido.json").then((r) => r.json()),
        fetch("geo/sigungu.json").then((r) => r.json()),
      ]);
      const firstLabel = map.getStyle().layers.find((x) => x.type === "symbol")?.id;
      map.addSource("sido", { type: "geojson", data: sido, generateId: true });
      map.addSource("sigungu", { type: "geojson", data: sgg });
      map.addLayer({ id: "sigungu-line", type: "line", source: "sigungu", minzoom: 7.8,
        paint: { "line-color": "#B7C4CC", "line-width": 0.8, "line-dasharray": [3, 2] } }, firstLabel);
      map.addLayer({ id: "sido-line", type: "line", source: "sido",
        paint: { "line-color": "#9FB0BA",
          "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.7, 10, 1.6] } }, firstLabel);
    } catch (e) { console.warn("행정경계 로드 실패", e); }
    onReady && onReady(map);
  });
  return map;
}

/* 핀 모양 (골재 LCA 맵 SHAPES에서): 기업=원, 기관=사각, 지역=마름모 */
const PIN_SHAPES = {
  "기업": '<circle cx="12" cy="12" r="8.5"/>',
  "기관": '<rect x="4" y="4" width="16" height="16" rx="2"/>',
  "지역": '<path d="M12 2.5 21.5 12 12 21.5 2.5 12Z"/>',
};
const STATUS_COLORS = { "후보": "#b45309", "진행중": "#0d7a4f", "완료": "#5f7268" };
function pinSvg(type, color, size = 26) {
  const shape = PIN_SHAPES[type] || PIN_SHAPES["기업"];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" stroke="#fff" stroke-width="2" stroke-linejoin="round">${shape}</svg>`;
}
function pinElement(client, size = 26) {
  const el = document.createElement("div");
  el.className = "client-pin";
  el.innerHTML = pinSvg(client.type, STATUS_COLORS[client.status] || "#07435B", size);
  el.title = `${client.name} (${client.type} · ${client.status})`;
  return el;
}
