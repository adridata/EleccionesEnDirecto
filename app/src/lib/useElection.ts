import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { buildCatalog, CUR_FALLBACK, pro, type Catalog } from './model';
import type { ChamberId, RawScope, ScopeResponse } from './types';

export const POLL_MS = 30_000;
// Provincias que en el Senado se dividen en islas (Illes Balears, Las Palmas, S. C. de Tenerife).
const ISLAND_PROVINCES = new Set(['07', '35', '38']);

export interface ChamberData { nat: RawScope; circs: RawScope[]; cur: string; regress: boolean }

export function useElection(chamber: ChamberId, detailScopeId: string | null) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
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
      const catP = catalog ? Promise.resolve(null) : api.catalog(s);
      const provP = api.night(chamber, 30, s);
      const islP = chamber === 'senado' ? api.night(chamber, 70, s).catch(() => null) : Promise.resolve(null);
      const turnP = api.turnout(s).catch(() => null);
      const detP = detailScopeId ? api.scope(chamber, detailScopeId, s).catch(() => null) : Promise.resolve(null);
      const [cat, prov, isl, turn, det] = await Promise.all([catP, provP, islP, turnP, detP]);
      if (cat) setCatalog(buildCatalog(cat));
      if (turn) setTurnout(turn);
      if (det?.scope && detailScopeId) setDetails(d => ({ ...d, [`${chamber}:${detailScopeId}`]: det.scope }));

      let circs = prov.mapa ?? [];
      if (chamber === 'senado') {
        circs = circs.filter(c => !ISLAND_PROVINCES.has(c.codigo)).concat(isl?.mapa ?? []);
      }
      const cur = (prov.mapa ?? []).find(m => m.convocatoria)?.convocatoria ?? CUR_FALLBACK;
      const mesas = pro(prov.scope?.escrutinio?.mesasEscrutadas);
      const before = prevMesas.current[chamber];
      if (before != null && mesas < before) {
        // Nunca se publica un escrutinio que retrocede: se mantiene el anterior.
        setData(d => (d[chamber] ? { ...d, [chamber]: { ...d[chamber]!, regress: true } } : d));
      } else {
        prevMesas.current[chamber] = mesas;
        setData(d => ({ ...d, [chamber]: { nat: prov.scope, circs, cur, regress: false } }));
      }
      setError(null);
      setLastFetch(new Date());
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError(navigator.onLine === false ? 'Sin conexión a internet' : (e as Error).message || 'Error de red');
      }
    } finally {
      if (inflight.current === ac) setLoading(false);
    }
  }, [chamber, detailScopeId, catalog]);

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

  return { catalog, data: data[chamber], turnout, details, lastFetch, error, loading, refresh };
}
