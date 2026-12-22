// SQLite 저장소 (Node 내장 node:sqlite — 별도 설치 없음)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const WATCHED = { name: '업체명', address: '주소', equipment: '설비', tel: '전화번호', method: '처리 방법' };

/** 기본 배출계수. 값이 확인되지 않은 항목은 null로 두고 계산에서 제외한다. */
const DEFAULT_FACTORS = [
  ['grid', '전력 (국가 전력배출계수)', 'kWh', 0.4173, '2023년 기준 0.4173 tCO2eq/MWh, 2025-12-18 기후에너지환경부 발표(언론보도 기준). 발전단·소비단 구분은 공식 고시 확인 필요'],
  ['lng', 'LNG 연소', 'Nm³', 2.18, 'IPCC 2006 기본계수 56.1 kgCO2/GJ × 순발열량 38.9 MJ/Nm³ 가정(CO2만). 사업장 실측값 우선'],
  ['diesel', '경유 연소', 'L', 2.61, 'IPCC 2006 기본계수 74.1 kgCO2/GJ × 순발열량 35.2 MJ/L 가정(CO2만)'],
  ['water', '공업용수', 'm³', null, '미설정 — 국가 LCI DB 값을 입력하세요'],
  ['truck', '화물차 운송', 't·km', 0.19748, '영국 DESNZ/BEIS 온실가스 환산계수 2025, 경유 대형 화물차(rigid) 평균 적재, 연료 연소만. Climatiq 게시값 기준이며 국내 값 확인 필요'],
  ['chemical', '약품(세척제 등)', 'kg', null, '미설정 — 물질별 LCI 값을 입력하세요'],
  ['landfill', '잔재물 매립', 't', null, '미설정 — 국가 LCI DB 값을 입력하세요'],
  ['incineration', '잔재물 소각', 't', null, '미설정 — 국가 LCI DB 값을 입력하세요'],
  ['proc_mechanical', '처리 기본값 · 물질 재활용', 't', 334.7, 'Faraca 외(2019) 덴마크 경질 폐플라스틱 LCA 인벤토리의 전력 (284+109 kWh)/(340+150 kg)=802 kWh/t × 전력계수 0.4173. 전력만 포함, 2차 자료 인용값이라 원문 확인 필요'],
  ['proc_pre', '처리 기본값 · 중간 가공', 't', null, '미설정 — 파쇄·압축 단계 값을 입력하세요'],
  ['proc_chemical', '처리 기본값 · 화학적 재활용', 't', null, '미설정 — 열분해 공정 값을 입력하세요'],
  ['proc_energy', '처리 기본값 · 에너지 회수', 't', null, '미설정 — 고형연료·소각열회수 값을 입력하세요'],
  ['proc_recovery', '처리 기본값 · 정제·회수', 't', null, '미설정'],
  ['virgin_credit', '신재 대체 회피효과', 't', null, '미설정 — 시스템 확장을 적용할 때만 음수로 입력하세요'],
];

export function openStore(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS facilities (id TEXT PRIMARY KEY, data TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS syncs (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, source TEXT NOT NULL, ok INTEGER NOT NULL, message TEXT, summary TEXT);
    CREATE TABLE IF NOT EXISTS changes (id INTEGER PRIMARY KEY AUTOINCREMENT, sync_id INTEGER NOT NULL, at TEXT NOT NULL, facility_id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT);
    CREATE TABLE IF NOT EXISTS excluded (name TEXT, address TEXT, equipment TEXT, reason TEXT, org TEXT);
    CREATE TABLE IF NOT EXISTS gaz (label TEXT PRIMARY KEY, sido TEXT, area TEXT, road TEXT, main INTEGER, sub INTEGER, lat REAL, lng REAL);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS factors (id TEXT PRIMARY KEY, label TEXT NOT NULL, unit TEXT NOT NULL, value REAL, source TEXT, updated TEXT);
    CREATE TABLE IF NOT EXISTS lca (id INTEGER PRIMARY KEY AUTOINCREMENT, facility_id TEXT NOT NULL, facility_name TEXT NOT NULL, year INTEGER NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS lca_fac ON lca(facility_id);
  `);
  const insF = db.prepare('INSERT OR IGNORE INTO factors VALUES (?,?,?,?,?,?)');
  for (const [id, label, unit, value, source] of DEFAULT_FACTORS) insF.run(id, label, unit, value, source, new Date().toISOString());

  // 사용자가 손대지 않은 '미설정' 기본값만 새 기본값으로 올린다.
  const upF = db.prepare("UPDATE factors SET value=?, source=? WHERE id=? AND value IS NULL AND source LIKE '미설정%'");
  for (const [id, , , value, source] of DEFAULT_FACTORS) if (value !== null) upF.run(value, source, id);

  const tx = (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const meta = {
    get: (k) => { const r = db.prepare('SELECT value FROM meta WHERE key=?').get(k); return r ? JSON.parse(r.value) : null; },
    set: (k, v) => db.prepare('INSERT INTO meta VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v)),
  };

  return {
    db, meta,
    facilities: () => db.prepare('SELECT data, first_seen FROM facilities WHERE active=1').all().map((r) => ({ ...JSON.parse(r.data), firstSeen: r.first_seen })),
    facility: (id) => { const r = db.prepare('SELECT data, active FROM facilities WHERE id=?').get(id); return r ? { ...JSON.parse(r.data), active: !!r.active } : null; },

    /** 새 수집 결과를 반영하고 이전 결과와의 차이를 기록한다 */
    applySync(source, result) {
      const at = new Date().toISOString();
      return tx(() => {
        const prev = new Map(db.prepare('SELECT id, data, active FROM facilities').all().map((r) => [r.id, r]));
        const first = prev.size === 0;
        const sync = db.prepare('INSERT INTO syncs (at, source, ok) VALUES (?,?,1)').run(at, source);
        const syncId = Number(sync.lastInsertRowid);
        const insC = db.prepare('INSERT INTO changes (sync_id, at, facility_id, name, kind, detail) VALUES (?,?,?,?,?,?)');
        const up = db.prepare('INSERT INTO facilities VALUES (?,?,1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, active=1, last_seen=excluded.last_seen');
        const n = { added: 0, changed: 0, removed: 0 };
        const seen = new Set();
        for (const f of result.facilities) {
          seen.add(f.id);
          const old = prev.get(f.id);
          if (!old || !old.active) { n.added++; if (!first) insC.run(syncId, at, f.id, f.name, 'added', f.equipment || f.special); }
          else {
            const o = JSON.parse(old.data);
            const diff = Object.keys(WATCHED).filter((k) => (o[k] || '') !== (f[k] || ''));
            if (diff.length) { n.changed++; insC.run(syncId, at, f.id, f.name, 'changed', diff.map((k) => `${WATCHED[k]}: ${o[k] || '없음'} → ${f[k] || '없음'}`).join(' / ')); }
          }
          up.run(f.id, JSON.stringify(f), at, at);
        }
        for (const [id, o] of prev) if (o.active && !seen.has(id)) {
          db.prepare('UPDATE facilities SET active=0 WHERE id=?').run(id);
          n.removed++; insC.run(syncId, at, id, JSON.parse(o.data).name, 'removed', null);
        }
        db.exec('DELETE FROM excluded');
        const insE = db.prepare('INSERT INTO excluded VALUES (?,?,?,?,?)');
        for (const e of result.excluded) insE.run(e.name, e.address, e.equipment, e.reason, e.org);
        if (result.gazetteer?.length) {
          db.exec('DELETE FROM gaz');
          const insG = db.prepare('INSERT INTO gaz VALUES (?,?,?,?,?,?,?,?)');
          for (const g of result.gazetteer) insG.run(g.label, g.sido, g.area, g.road, g.main, g.sub, g.lat, g.lng);
        }
        meta.set('funnel', result.funnel);
        meta.set('coverage', result.coverage || null);
        db.prepare('UPDATE syncs SET summary=?, message=? WHERE id=?').run(JSON.stringify(n), first ? '최초 수집' : null, syncId);
        return { syncId, at, first, ...n };
      });
    },
    failSync: (source, message) => db.prepare('INSERT INTO syncs (at, source, ok, message) VALUES (?,?,0,?)').run(new Date().toISOString(), source, message),
    gazetteer: () => db.prepare('SELECT * FROM gaz').all(),
    syncs: (limit = 20) => db.prepare('SELECT * FROM syncs ORDER BY id DESC LIMIT ?').all(limit).map((r) => ({ ...r, ok: !!r.ok, summary: r.summary ? JSON.parse(r.summary) : null })),
    changes: (limit = 100) => db.prepare('SELECT * FROM changes ORDER BY id DESC LIMIT ?').all(limit),
    excluded: (reason, limit = 200) => (reason ? db.prepare('SELECT * FROM excluded WHERE reason=? LIMIT ?').all(reason, limit) : db.prepare('SELECT * FROM excluded LIMIT ?').all(limit)),

    factors: () => db.prepare('SELECT * FROM factors').all(),
    setFactor(id, { label, unit, value, source }) {
      db.prepare('INSERT INTO factors VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET label=excluded.label, unit=excluded.unit, value=excluded.value, source=excluded.source, updated=excluded.updated')
        .run(id, label, unit, value, source || '', new Date().toISOString());
    },
    lcaList: (facilityId) => (facilityId ? db.prepare('SELECT * FROM lca WHERE facility_id=? ORDER BY updated DESC').all(facilityId) : db.prepare('SELECT * FROM lca ORDER BY updated DESC').all()).map((r) => ({ ...r, data: JSON.parse(r.data) })),
    lcaGet: (id) => { const r = db.prepare('SELECT * FROM lca WHERE id=?').get(id); return r ? { ...r, data: JSON.parse(r.data) } : null; },
    lcaSave(rec) {
      const now = new Date().toISOString();
      if (rec.id) {
        const r = db.prepare('UPDATE lca SET year=?, status=?, data=?, updated=? WHERE id=?').run(rec.year, rec.status, JSON.stringify(rec.data), now, rec.id);
        return r.changes ? rec.id : null;
      }
      return Number(db.prepare('INSERT INTO lca (facility_id, facility_name, year, status, data, created, updated) VALUES (?,?,?,?,?,?,?)')
        .run(rec.facility_id, rec.facility_name, rec.year, rec.status, JSON.stringify(rec.data), now, now).lastInsertRowid);
    },
    lcaDelete: (id) => db.prepare('DELETE FROM lca WHERE id=?').run(id).changes > 0,
  };
}
