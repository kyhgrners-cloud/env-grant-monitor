/* 관리 대상(기업·기관·지역) 저장 모듈.
   data/clients.json(저장소에 커밋된 기본 데이터)을 읽고,
   수정이 생기면 이 브라우저의 localStorage에 전체 복사본을 보관한다.
   "JSON 내보내기"로 받은 파일을 data/clients.json으로 커밋하면 모두에게 공개된다. */

const CLIENTS_LS_KEY = "clients-data-v1";

async function loadClients() {
  const local = localStorage.getItem(CLIENTS_LS_KEY);
  if (local) {
    try { return { clients: JSON.parse(local), source: "local" }; }
    catch { localStorage.removeItem(CLIENTS_LS_KEY); }
  }
  try {
    const r = await fetch("data/clients.json?t=" + Date.now());
    const j = await r.json();
    return { clients: j.clients || [], source: "site" };
  } catch { return { clients: [], source: "site" }; }
}

function saveClients(list) {
  localStorage.setItem(CLIENTS_LS_KEY, JSON.stringify(list));
}

function newClientId() {
  return "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function upsertClient(list, client) {
  const i = list.findIndex((c) => c.id === client.id);
  if (i >= 0) list[i] = client; else list.push(client);
  saveClients(list);
  return list;
}

function removeClient(list, id) {
  const next = list.filter((c) => c.id !== id);
  saveClients(next);
  return next;
}

function resetClientsToSite() {
  localStorage.removeItem(CLIENTS_LS_KEY);
}

function exportClientsJson(list) {
  const blob = new Blob(
    [JSON.stringify({ updated: new Date().toISOString().slice(0, 10), clients: list }, null, 1)],
    { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "clients.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function importClientsJson(file, cb) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const j = JSON.parse(reader.result);
      const list = Array.isArray(j) ? j : j.clients;
      if (!Array.isArray(list)) throw new Error("clients 배열이 없습니다");
      saveClients(list);
      cb(null, list);
    } catch (e) { cb(e); }
  };
  reader.readAsText(file, "utf-8");
}

function exportClientsCsv(list) {
  const esc = (v) => {
    let s = String(v ?? "");
    if (/^[=+@\t]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["유형", "이름", "지역", "주소", "상태", "메모", "위도", "경도"];
  const rows = list.map((c) => [c.type, c.name, c.region, c.address, c.status, c.memo, c.lat, c.lng]);
  const csv = "﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = "관리대상.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
