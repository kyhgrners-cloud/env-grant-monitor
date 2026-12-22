import { useEffect, useRef, useState } from 'react';
import { AttributionControl, FullscreenControl, GeolocateControl, LngLatBounds, Map as MlMap, Marker, NavigationControl, Popup, ScaleControl, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { asset, circle, coord } from './lib.js';
import { MAP_COLORS as T } from './themes.js';

setWorkerUrl(workerUrl);

const KOREA = [[125.4, 33.0], [130.2, 38.75]];
const MAX = [[121.5, 31.2], [134.5, 40.2]];
const STYLES = { light: 'https://tiles.openfreemap.org/styles/positron', detail: 'https://tiles.openfreemap.org/styles/liberty' };
const FALLBACK = { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': T.water } }] };
const KO = ['coalesce', ['get', 'name:ko'], ['get', 'name:nonlatin'], ['get', 'name']];
const empty = { type: 'FeatureCollection', features: [] };

/** OpenFreeMap 스타일을 한글 라벨·차분한 색으로 다듬는다 */
async function loadStyle(kind) {
  try {
    const s = await (await fetch(STYLES[kind], { signal: AbortSignal.timeout(8000) })).json();
    s.layers = s.layers.filter((l) => !/shield|label_country|boundary_disputed|^poi/.test(l.id)).map((l) => {
      if (l.type === 'symbol' && l.layout?.['text-field'] && /name/.test(JSON.stringify(l.layout['text-field']))) l = { ...l, layout: { ...l.layout, 'text-field': KO } };
      if (l.id === 'water') l = { ...l, paint: { ...l.paint, 'fill-color': T.water } };
      if (kind === 'light') {
        const paint = { ...l.paint };
        if (l.id === 'background') paint['background-color'] = T.land;
        if (l.id === 'park' || l.id === 'landcover_wood') { paint['fill-color'] = T.green; paint['fill-opacity'] = 0.8; }
        l = { ...l, paint };
      }
      return l;
    });
    return { style: s, online: true };
  } catch { return { style: FALLBACK, online: false }; }
}

const toFC = (list) => ({ type: 'FeatureCollection', features: list.filter((f) => f.lat).map((f) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [f.mlng ?? f.lng, f.mlat ?? f.lat] }, properties: { id: f.id, name: f.company, family: f.family, u: f.uncert ? 1 : 0 } })) });
const both = (a, b) => ({ type: 'FeatureCollection', features: [...toFC(a).features, ...toFC(b || []).features] });
/** 미인증 공장 묶음 색(인증 공장 묶음은 흰 바탕 도넛, 미인증은 회색 원) */
const UGRAY = '#7f918a';
const ULAYERS = ['unc-pt', 'unc-pts-all'];

function donut(props, families) {
  const total = props.point_count, size = Math.min(66, 30 + Math.sqrt(total) * 2.5), r = size / 2, w = total > 40 ? 6 : 5;
  const c = 2 * Math.PI * (r - w / 2);
  let off = 0, arcs = '';
  const label = [];
  for (const m of families) {
    const n = props[m.id] || 0;
    if (!n) continue;
    label.push(`${m.label} ${n}`);
    const len = (n / total) * c, gap = len > 6 && n < total ? 2 : 0;
    arcs += `<circle cx="${r}" cy="${r}" r="${r - w / 2}" fill="none" stroke="${m.color}" stroke-width="${w}" stroke-dasharray="${len - gap} ${c - len + gap}" stroke-dashoffset="${-off}" transform="rotate(-90 ${r} ${r})"/>`;
    off += len;
  }
  const el = document.createElement('button');
  el.className = 'donut';
  el.style.width = el.style.height = `${size}px`;
  el.title = label.join(' · ');
  el.setAttribute('aria-label', `공장 ${total}곳 확대: ${label.join(', ')}`);
  el.innerHTML = `<svg width="${size}" height="${size}" aria-hidden="true"><circle cx="${r}" cy="${r}" r="${r}" fill="#fff"/>${arcs}</svg><b>${total}</b>`;
  return el;
}

export default function MapView({ list, ulist = [], families, selected, onSelect, mode, basemap, radius, setRadius, onBounds, mapRef, onRegion, picking, setPicking, plan, setDest, padding }) {
  const box = useRef(null);
  const live = useRef({});
  const [cursor, setCursor] = useState(null);
  const [online, setOnline] = useState(true);
  const [ready, setReady] = useState(0);
  live.current = { list, ulist, families, selected, onSelect, mode, radius, setRadius, onBounds, picking, setPicking, onRegion, setDest, padding };

  useEffect(() => {
    let dead = false, map, popup;
    const markers = {}; let shown = {};
    const geo = {};

    const addLayers = async () => {
      const { list: l, ulist: ul, families: ms, radius: rd, mode: md, selected: sel } = live.current;
      const get = async (k) => (geo[k] ??= await fetch(asset(`geo/${k}.json`)).then((r) => r.json()));
      const [sido, sgg] = await Promise.all([get('sido'), get('sigungu')]);
      if (dead || map.getSource('fac')) return;
      const firstLabel = map.getStyle().layers.find((x) => x.type === 'symbol')?.id;
      map.addSource('sido', { type: 'geojson', data: sido, generateId: true });
      map.addSource('sigungu', { type: 'geojson', data: sgg });
      const bare = !map.getSource('openmaptiles');
      map.addLayer({ id: 'sido-fill', type: 'fill', source: 'sido', paint: { 'fill-color': bare ? T.land : T.line, 'fill-opacity': bare ? 1 : ['interpolate', ['linear'], ['zoom'], 7.5, ['case', ['boolean', ['feature-state', 'hover'], false], 0.06, 0.0001], 8.5, 0] } }, firstLabel);
      map.addLayer({ id: 'sigungu-line', type: 'line', source: 'sigungu', minzoom: 7.8, paint: { 'line-color': '#B7C4CC', 'line-width': 0.8, 'line-dasharray': [3, 2] } }, firstLabel);
      map.addLayer({ id: 'sido-line', type: 'line', source: 'sido', paint: { 'line-color': '#9FB0BA', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.7, 10, 1.6] } }, firstLabel);

      map.addSource('radius', { type: 'geojson', data: rd.center ? circle(rd.center, rd.km) : empty });
      map.addLayer({ id: 'radius-fill', type: 'fill', source: 'radius', paint: { 'fill-color': T.line, 'fill-opacity': 0.05 } });
      map.addLayer({ id: 'radius-line', type: 'line', source: 'radius', paint: { 'line-color': T.line, 'line-width': 1.5, 'line-dasharray': [2, 2] } });

      map.addSource('plan', { type: 'geojson', data: empty });
      map.addLayer({ id: 'plan-thin', type: 'line', source: 'plan', filter: ['!', ['get', 'main']], paint: { 'line-color': T.line, 'line-opacity': 0.3, 'line-width': 1.5, 'line-dasharray': [2, 2] } });
      map.addLayer({ id: 'plan-case', type: 'line', source: 'plan', filter: ['get', 'main'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 7 } });
      map.addLayer({ id: 'plan-main', type: 'line', source: 'plan', filter: ['get', 'main'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': T.line, 'line-width': 3.5 } });

      const data = toFC(l);
      const props = Object.fromEntries(ms.map((m) => [m.id, ['+', ['case', ['==', ['get', 'family'], m.id], 1, 0]]]));
      map.addSource('fac', { type: 'geojson', data, cluster: true, clusterRadius: 52, clusterMaxZoom: 12, clusterProperties: props });
      map.addSource('fac-all', { type: 'geojson', data });
      map.addSource('heat', { type: 'geojson', data: both(l, ul) });
      map.addLayer({ id: 'heat', type: 'heatmap', source: 'heat', layout: { visibility: 'none' }, paint: { 'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 5, 16, 10, 42], 'heatmap-weight': 0.28, 'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 11, 1.8], 'heatmap-opacity': 0.75, 'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(18,59,48,0)', 0.2, '#cfe8da', 0.5, '#6dbb94', 0.8, '#1d7a5a', 1, '#123b30'] } }, firstLabel);

      // 미인증 공장(조사 자료): 빈 원. 테두리 색 = 제품군 분류 색. 인증 공장 핀보다 아래에 그린다.
      const udata = toFC(ul);
      map.addSource('unc', { type: 'geojson', data: udata, cluster: true, clusterRadius: 40, clusterMaxZoom: 11 });
      map.addSource('unc-all', { type: 'geojson', data: udata });
      const famColor = ['match', ['get', 'family'], ...ms.flatMap((m) => [m.id, m.color]), '#62786e'];
      const ring = { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 2.6, 9, 3.6, 13, 5.5], 'circle-color': '#fff', 'circle-stroke-color': famColor, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 5, 1.4, 12, 2.2] };
      map.addLayer({ id: 'unc-cl', type: 'circle', source: 'unc', filter: ['has', 'point_count'], paint: { 'circle-radius': ['step', ['get', 'point_count'], 9, 10, 11, 50, 13, 200, 16, 1000, 19], 'circle-color': UGRAY, 'circle-opacity': 0.85, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
      if (!bare) map.addLayer({ id: 'unc-cl-n', type: 'symbol', source: 'unc', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Regular'], 'text-size': 10.5, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff' } });
      map.addLayer({ id: 'unc-pt', type: 'circle', source: 'unc', filter: ['!', ['has', 'point_count']], paint: ring });
      map.addLayer({ id: 'unc-pts-all', type: 'circle', source: 'unc-all', layout: { visibility: 'none' }, paint: ring });
      map.addLayer({ id: 'unc-sel', type: 'circle', source: 'unc-all', filter: ['==', ['get', 'id'], sel || ''], paint: { 'circle-radius': 13, 'circle-color': T.line, 'circle-opacity': 0.14, 'circle-stroke-color': T.line, 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'unc-sel-pt', type: 'circle', source: 'unc-all', filter: ['==', ['get', 'id'], sel || ''], paint: { ...ring, 'circle-radius': 6.5, 'circle-stroke-width': 3 } });
      if (!bare) map.addLayer({ id: 'unc-labels', type: 'symbol', source: 'unc', minzoom: 12.5, filter: ['!', ['has', 'point_count']], layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 0.8], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': '#55665e', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });

      // 제품군 분류별 PNG 핀(64px, 2배 해상도 → 화면에서 최대 32px). scripts/make-pins.ps1로 만든다.
      await Promise.all(ms.map(async (m) => {
        if (map.hasImage(`pin-${m.id}`)) return;
        try { const r = await map.loadImage(asset(`img/pins/${m.icon || m.id}.png`)); if (!dead && !map.hasImage(`pin-${m.id}`)) map.addImage(`pin-${m.id}`, r.data, { pixelRatio: 2 }); } catch { /* 아이콘이 없으면 핀 없이 진행 */ }
      }));
      if (dead) return;
      const pin = { 'icon-image': ['concat', 'pin-', ['get', 'family']], 'icon-allow-overlap': true, 'icon-ignore-placement': true };
      // 너무 크지 않게: 전국 화면 약 18px → 확대하면 28px
      const size = ['interpolate', ['linear'], ['zoom'], 5, 0.56, 9, 0.7, 13, 0.88];
      map.addLayer({ id: 'sel-halo', type: 'circle', source: 'fac-all', filter: ['==', ['get', 'id'], sel || ''], paint: { 'circle-radius': 19, 'circle-color': T.line, 'circle-opacity': 0.14, 'circle-stroke-color': T.line, 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'pins', type: 'symbol', source: 'fac', filter: ['!', ['has', 'point_count']], layout: { ...pin, 'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.62, 13, 0.88] } });
      map.addLayer({ id: 'pins-all', type: 'symbol', source: 'fac-all', layout: { ...pin, 'icon-size': size, visibility: 'none' } });
      map.addLayer({ id: 'sel-pin', type: 'symbol', source: 'fac-all', filter: ['==', ['get', 'id'], sel || ''], layout: { ...pin, 'icon-size': 1.05 } });
      if (!bare) map.addLayer({ id: 'pin-labels', type: 'symbol', source: 'fac', minzoom: 11.5, filter: ['!', ['has', 'point_count']], layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': '#14202B', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
      applyMode(md);
      setReady((n) => n + 1);
    };

    const applyMode = (md) => {
      if (!map.getLayer('pins-all')) return;
      const vis = (id, on) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
      vis('heat', md === 'heat'); vis('pins', md === 'cluster'); vis('pin-labels', md === 'cluster'); vis('pins-all', md === 'points');
      for (const id of ['unc-cl', 'unc-cl-n', 'unc-pt', 'unc-labels']) vis(id, md === 'cluster');
      vis('unc-pts-all', md === 'points');
      updateMarkers();
    };
    const updateMarkers = () => {
      const next = {};
      if (live.current.mode === 'cluster' && map.getSource('fac') && map.isSourceLoaded('fac')) {
        for (const f of map.querySourceFeatures('fac')) {
          const p = f.properties;
          if (!p.cluster) continue;
          const key = `${p.cluster_id}:${p.point_count}:${f.geometry.coordinates.map((v) => v.toFixed(3))}`;
          if (next[key]) continue;
          if (!markers[key]) {
            const el = donut(p, live.current.families);
            el.addEventListener('click', (e) => { e.stopPropagation(); openCluster(p.cluster_id, f.geometry.coordinates); });
            markers[key] = new Marker({ element: el }).setLngLat(f.geometry.coordinates);
          }
          next[key] = markers[key];
          if (!shown[key]) markers[key].addTo(map);
        }
      } else if (live.current.mode === 'cluster' && map.getSource('fac')) return;
      for (const k in shown) if (!next[k]) { shown[k].remove(); delete markers[k]; }
      shown = next;
    };
    const openCluster = async (id, center, srcId = 'fac') => {
      const src = map.getSource(srcId);
      const z = await src.getClusterExpansionZoom(id);
      if (z <= 13.5 && map.getZoom() < z) return map.easeTo({ center, zoom: z + 0.3, duration: 600 });
      const leaves = await src.getClusterLeaves(id, 100, 0);
      choose(leaves.map((x) => x.properties), center);
    };
    /** 같은 위치에 여러 업체가 겹치면 목록에서 고르게 한다 */
    const choose = (items, at) => {
      if (items.length === 1) return live.current.onSelect(items[0].id);
      popup?.remove();
      const el = document.createElement('div');
      el.className = 'chooser';
      const h = document.createElement('p'); h.textContent = `이 위치의 공장 ${items.length}곳`; el.append(h);
      for (const it of items) {
        const b = document.createElement('button'); b.textContent = it.u ? `${it.name} (미인증)` : it.name;
        if (it.u) b.className = 'u';
        b.onclick = () => { popup.remove(); live.current.onSelect(it.id); };
        el.append(b);
      }
      popup = new Popup({ closeButton: true, maxWidth: '280px', offset: 12 }).setLngLat(at).setDOMContent(el).addTo(map);
    };

    (async () => {
      const { style, online: ok } = await loadStyle(basemap);
      if (dead) return;
      setOnline(ok);
      map = new MlMap({ container: box.current, style, bounds: KOREA, fitBoundsOptions: { padding: live.current.padding }, maxBounds: MAX, minZoom: 5, maxZoom: 18, localIdeographFontFamily: "'IBM Plex Sans KR', sans-serif", attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false });
      map.touchZoomRotate.disableRotation();
      mapRef.current = map;
      map.__applyMode = applyMode; map.__addLayers = addLayers;
      map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
      map.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true }, fitBoundsOptions: { maxZoom: 11 } }), 'bottom-right');
      map.addControl(new FullscreenControl({ container: document.querySelector('.map-area') }), 'bottom-right');
      map.addControl(new ScaleControl({ maxWidth: 110 }), 'bottom-left');
      map.addControl(new AttributionControl({ compact: true, customAttribution: '행정경계 통계청(KOSTAT)' }), 'bottom-left');
      map.on('style.load', addLayers);
      map.on('render', updateMarkers);
      const bounds = () => live.current.onBounds(map.getBounds(), map.getZoom());
      map.on('moveend', bounds);
      map.once('load', () => { bounds(); box.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'); });
      map.on('mousemove', (e) => setCursor(e.lngLat));
      map.on('mouseout', () => setCursor(null));

      let hov = null;
      const setHover = (id) => { if (hov !== null) map.setFeatureState({ source: 'sido', id: hov }, { hover: false }); hov = id; if (id !== null) map.setFeatureState({ source: 'sido', id }, { hover: true }); };
      map.on('mousemove', (e) => {
        if (!map.getLayer('pins')) return;
        const pt = map.queryRenderedFeatures(e.point, { layers: ['pins', 'pins-all', ...ULAYERS, 'unc-cl'] });
        const s = !pt.length && map.getZoom() < 8.5 ? map.queryRenderedFeatures(e.point, { layers: ['sido-fill'] })[0] : null;
        if ((s?.id ?? null) !== hov) setHover(s?.id ?? null);
        map.getCanvas().style.cursor = live.current.picking ? 'crosshair' : pt.length || s ? 'pointer' : '';
      });
      map.on('click', (e) => {
        if (live.current.picking) {
          const p = { lat: +e.lngLat.lat.toFixed(5), lng: +e.lngLat.lng.toFixed(5) };
          if (live.current.picking === 'dest') live.current.setDest({ ...p, label: '지도에서 지정한 현장', level: 'manual' });
          else live.current.setRadius((r) => ({ ...r, center: p, label: '지정한 지점' }));
          return live.current.setPicking(null);
        }
        if (!map.getLayer('pins')) return;
        const pt = map.queryRenderedFeatures([[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]], { layers: ['pins', 'pins-all', ...ULAYERS] });
        const items = [...new Map(pt.map((f) => [f.properties.id, f.properties])).values()];
        if (items.length) return choose(items, e.lngLat);
        const uc = map.queryRenderedFeatures(e.point, { layers: ['unc-cl'] })[0];
        if (uc) return openCluster(uc.properties.cluster_id, uc.geometry.coordinates, 'unc');
        // 빈 곳을 누르면 시도 → 시군구 순서로 확대
        const z = map.getZoom();
        if (z >= 10 || live.current.mode === 'heat' && z >= 9) return;
        const s = map.queryRenderedFeatures(e.point, { layers: ['sido-fill'] })[0];
        if (!s) return;
        if (z < 7.8) live.current.onRegion(s.properties.sido);
        else fitTo(map, geo.sigungu.features.filter((f) => contains(f.geometry, e.lngLat)), live.current.padding, 11.5);
      });
    })();
    return () => { dead = true; popup?.remove(); Object.values(shown).forEach((m) => m.remove()); map?.remove(); mapRef.current = null; };
  }, []);

  // 배경지도 전환
  const firstBase = useRef(true);
  useEffect(() => {
    if (firstBase.current) { firstBase.current = false; return; }
    const map = mapRef.current;
    if (!map) return;
    loadStyle(basemap).then(({ style, online: ok }) => { setOnline(ok); mapRef.current?.setStyle(style, { diff: false }); });
  }, [basemap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource('fac')) return;
    const d = toFC(list), u = toFC(ulist);
    map.getSource('fac').setData(d); map.getSource('fac-all').setData(d);
    map.getSource('unc')?.setData(u); map.getSource('unc-all')?.setData(u);
    map.getSource('heat')?.setData({ type: 'FeatureCollection', features: [...d.features, ...u.features] });
  }, [list, ulist, ready]);
  useEffect(() => { mapRef.current?.__applyMode?.(mode); }, [mode, ready]);
  useEffect(() => {
    const map = mapRef.current;
    for (const l of ['sel-halo', 'sel-pin', 'unc-sel', 'unc-sel-pt']) if (map?.getLayer(l)) map.setFilter(l, ['==', ['get', 'id'], selected || '']);
  }, [selected, ready]);
  useEffect(() => { mapRef.current?.getSource('radius')?.setData(radius.center ? circle(radius.center, radius.km) : empty); }, [radius, ready]);

  // 최적 업체 찾기: 도착지·순위·경로
  const planMarks = useRef([]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource('plan')) return;
    planMarks.current.forEach((m) => m.remove());
    planMarks.current = [];
    if (!plan) { map.getSource('plan').setData(empty); return; }
    const { dest, top, main } = plan;
    const el = document.createElement('div');
    el.className = 'dest'; el.title = '현장 (끌어서 옮길 수 있습니다)'; el.innerHTML = '<span>현장</span>';
    const om = new Marker({ element: el, draggable: true, anchor: 'bottom' }).setLngLat([dest.lng, dest.lat]).addTo(map);
    om.on('dragend', () => { const p = om.getLngLat(); live.current.setDest({ ...dest, lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5), level: 'manual' }); });
    planMarks.current.push(om);
    top.forEach((t, i) => {
      const b = document.createElement('button');
      b.className = `rank ${t.id === plan.pick ? 'on' : ''}`; b.textContent = t.rank; b.title = t.name;
      b.addEventListener('click', (e) => { e.stopPropagation(); live.current.onSelect(t.id); });
      planMarks.current.push(new Marker({ element: b, anchor: 'bottom', offset: [0, -8] }).setLngLat([t.lng, t.lat]).addTo(map));
    });
    map.getSource('plan').setData({ type: 'FeatureCollection', features: top.map((t) => ({ type: 'Feature', properties: { main: t.id === plan.pick }, geometry: t.id === plan.pick && main ? main : { type: 'LineString', coordinates: [[t.lng, t.lat], [dest.lng, dest.lat]] } })) });
  }, [plan, ready]);

  return (
    <div className={`map-box ${picking ? 'picking' : ''}`}>
      <div ref={box} className="map" />
      {!online && <div className="offline">배경지도 서버에 연결할 수 없어 행정경계만 표시합니다.</div>}
      <div className="readout" aria-hidden="true">{cursor ? coord(cursor) : '위도·경도'}</div>
    </div>
  );
}

function contains(geom, p) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  return polys.some(([ring]) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > p.lat !== yj > p.lat && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}
/** 여러 도형을 한 화면에 맞춘다. 먼 섬 때문에 과도하게 축소되지 않도록 가장 큰 덩어리를 기준으로 한다 */
export function fitTo(map, features, padding = 60, maxZoom = 10) {
  const b = new LngLatBounds();
  for (const f of features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const main = polys.map((p) => p[0]).sort((a, c) => c.length - a.length)[0];
    main.forEach((c) => b.extend(c));
  }
  if (!b.isEmpty()) map.fitBounds(b, { padding, maxZoom, duration: 800 });
}
export const fitKorea = (map, padding = 40) => map.fitBounds(KOREA, { padding, duration: 800 });
export function fitPoints(map, pts, padding) {
  const b = new LngLatBounds();
  pts.forEach((p) => b.extend([p.lng, p.lat]));
  if (!b.isEmpty()) map.fitBounds(b, { padding, maxZoom: 12, duration: 800 });
}
