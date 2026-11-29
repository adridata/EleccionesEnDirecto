import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { buildCatalog, CUR_FALLBACK, PREV, pro, type Catalog } from './model';
import catalogo from '../data/catalogo.json';
import senadoCirc from '../data/senado-circunscripciones.json';

type SenCirc = { codigo: string; nombre: string; nivel: number; scopeId: string; senadores: number };
const SEN_CIRCS = (senadoCirc as { circunscripciones: SenCirc[] }).circunscripciones;

/** Asegura que salen las 60 circunscripciones del Senado con sus senadores, aunque la API aún no los dé. */
export function completeSenate(apiCircs: RawScope[]): RawScope[] {
  const byId = new Map(apiCircs.filter(c => c.id?.scopeId).map(c => [c.id!.scopeId, c]));
  const byKey = new Map(apiCircs.map(c => [`${c.nivel}-${c.codigo}`, c]));
  const used = new Set<RawScope>();
  const out: RawScope[] = SEN_CIRCS.map(t => {
    const api = byId.get(t.scopeId) ?? byKey.get(`${t.nivel}-${t.codigo}`);
    if (api) {
      used.add(api);
      const e = api.escrutinio ?? {};
      return { ...api, id: api.id ?? { scopeId: t.scopeId, eleccion: 3 }, escrutinio: { ...e, cargos: e.cargos || t.senadores } };
    }
    return { codigo: t.codigo, nombre: t.nombre, nivel: t.nivel, numMesas: 0, id: { scopeId: t.scopeId, eleccion: 3 }, escrutinio: { cargos: t.senadores, partidos: [] } };
  });
  // Lo que la API dé y no esté en la tabla, se añade tal cual.
  return out.concat(apiCircs.filter(c => !used.has(c)));
}
export const SEN_PLACEHOLDER: RawScope = { codigo: '1', nombre: 'ESPAÑA', nivel: 1, numMesas: 0, escrutinio: { cargos: 208, partidos: [] } };
import type { ChamberId, RawScope, ScopeResponse } from './types';

export const POLL_MS = 30_000;
// Provincias que en el Senado se dividen en islas (Illes Balears, Las Palmas, S. C. de Tenerife).
const ISLAND_PROVINCES = new Set(['07', '35', '38']);

export interface ChamberData { nat: RawScope; circs: RawScope[]; cur: string; regress: boolean }

// ---------- 2023: resultados completos por circunscripción, guardados en el móvil ----------
const CACHE_KEY = 'eed-2023-v1';
const scopeKey = (c: ChamberId, s: RawScope) => `${c}:${s.nivel}-${s.codigo}`;
/** Solo se guarda lo que hace falta para pintar 2023. */
function trim2023(s: RawScope): RawScope {
  const e = s.escrutinio ?? {};
  return {
    codigo: s.codigo, nombre: s.nombre, nivel: s.nivel, numMesas: s.numMesas, id: s.id ?? null, convocatoria: s.convocatoria,
    escrutinio: {
      cargos: e.cargos,
      partidos: (e.partidos ?? []).map(p => ({ codigo: p.codigo, partidosEnfrentamiento: (p.partidosEnfrentamiento ?? []).filter(x => x.convocatoria === PREV) }))
        .filter(p => p.partidosEnfrentamiento.length),
      escrutinioAnt: (e.escrutinioAnt ?? []).filter(x => x.convocatoria === PREV),
    },
  };
}
function readCache(): Record<string, RawScope> {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, RawScope>; } catch { return {}; }
}
function writeCache(v: Record<string, RawScope>) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(v)); } catch { /* sin almacenamiento: se vuelve a descargar */ }
}

export function useElection(chamber: ChamberId, detailScopeId: string | null) {
  // El catálogo va incluido en la app (para pintar sin conexión) y se refresca desde la API.
  const [catalog, setCatalog] = useState<Catalog | null>(() => buildCatalog(catalogo as never));
  const [catalogFresh, setCatalogFresh] = useState(false);
  const [full2023, setFull2023] = useState<Record<string, RawScope>>(readCache);
  const loading2023 = useRef(new Set<string>());
  const [data, setData] = useState<Partial<Record<ChamberId, ChamberData>>>({});
  const [turnout, setTurnout] = useState<ScopeResponse | null>(null);
  const [details, setDetails] = useState<Record<string, RawScope>>({});
  const [lastFetch, setLastFetch] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const prevMesas = useRef<Partial<Record<ChamberId, number>>>({});
  const inflight = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    inflight.current?.abort();
    const ac = new AbortController();
    inflight.current = ac;
    setLoading(true);
    try {
      const s = ac.signal;
      const catP = catalogFresh ? Promise.resolve(null) : api.catalog(s).catch(() => null);
      // En el Senado un fallo de la API no deja la pantalla vacía: se pintan las circunscripciones de la tabla.
      const provP = chamber === 'senado' ? api.night(chamber, 30, s).catch(() => null) : api.night(chamber, 30, s);
      const islP = chamber === 'senado' ? api.night(chamber, 70, s).catch(() => null) : Promise.resolve(null);
      const turnP = api.turnout(s).catch(() => null);
      const detP = detailScopeId ? api.scope(chamber, detailScopeId, s).catch(() => null) : Promise.resolve(null);
      const [cat, prov, isl, turn, det] = await Promise.all([catP, provP, islP, turnP, detP]);
      if (cat) { setCatalog(buildCatalog(cat)); setCatalogFresh(true); }
      if (turn) setTurnout(turn);
      if (det?.scope && detailScopeId) setDetails(d => ({ ...d, [`${chamber}:${detailScopeId}`]: det.scope }));

      let circs = prov?.mapa ?? [];
      if (chamber === 'senado') {
        circs = completeSenate(circs.filter(c => !ISLAND_PROVINCES.has(c.codigo)).concat(isl?.mapa ?? []));
      }
      const natScope = prov?.scope ?? SEN_PLACEHOLDER;
      const cur = (prov?.mapa ?? []).find(m => m.convocatoria)?.convocatoria ?? CUR_FALLBACK;
      const mesas = pro(natScope.escrutinio?.mesasEscrutadas);
      const before = prevMesas.current[chamber];
      if (before != null && mesas < before) {
        // Nunca se publica un escrutinio que retrocede: se mantiene el anterior.
        setData(d => (d[chamber] ? { ...d, [chamber]: { ...d[chamber]!, regress: true } } : d));
      } else {
        prevMesas.current[chamber] = mesas;
        setData(d => ({ ...d, [chamber]: { nat: natScope, circs, cur, regress: false } }));
      }
      setError(prov ? null : 'la web de Interior no ha dado los datos del Senado; se muestran las circunscripciones sin resultados');
      setLastFetch(new Date());
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError(navigator.onLine === false ? 'sin conexión a internet' : e instanceof TypeError ? 'Interior no permite leer sus datos desde otras webs' : (e as Error).message || 'error de red');
      }
    } finally {
      if (inflight.current === ac) setLoading(false);
    }
  }, [chamber, detailScopeId, catalogFresh]);

  // Sondeo cada 30 s; se pausa con la pantalla bloqueada o la pestaña oculta y se reanuda al volver.
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    refreshRef.current();
  }, [chamber, detailScopeId]);
  useEffect(() => {
    const tick = () => { if (!document.hidden) refreshRef.current(); };
    const id = window.setInterval(tick, POLL_MS);
    const onVis = () => { if (!document.hidden) refreshRef.current(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', onVis); };
  }, []);

  /** Descarga (una sola vez) el detalle completo de 2023 de cada circunscripción, de 4 en 4. */
  const ensure2023 = useCallback(async (c: ChamberId, circs: RawScope[]) => {
    const todo = circs.filter(s => s.id?.scopeId && !full2023[scopeKey(c, s)] && !loading2023.current.has(scopeKey(c, s)));
    if (!todo.length) return;
    todo.forEach(s => loading2023.current.add(scopeKey(c, s)));
    const queue = [...todo];
    const worker = async () => {
      while (queue.length) {
        const s = queue.shift()!;
        // Lo ya pedido no se vuelve a pedir; solo se libera si falla, para reintentarlo más tarde.
        try {
          const r = await api.scope(c, s.id!.scopeId);
          if (!r?.scope) throw new Error('vacío');
          const t = trim2023({ ...r.scope, id: s.id, nivel: s.nivel, codigo: s.codigo });
          setFull2023(prev => { const next = { ...prev, [scopeKey(c, s)]: t }; writeCache(next); return next; });
        } catch {
          loading2023.current.delete(scopeKey(c, s));
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }, [full2023]);

  const get2023 = useCallback((c: ChamberId, s: RawScope) => full2023[scopeKey(c, s)] ?? null, [full2023]);

  return { catalog, data: data[chamber], turnout, details, lastFetch, error, loading, refresh, ensure2023, get2023 };
}
