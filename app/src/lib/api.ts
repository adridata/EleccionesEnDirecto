import type { CatalogResponse, ChamberId, ScopeResponse } from './types';

export const ORIGIN = 'https://resultados.29neleccionesgenerales.es';
const BASE = `${ORIGIN}/backend-difu`;
export const SPAIN = '00000000000000000000000b';

export const CHAMBERS: Record<ChamberId, { elec: number; ord: number; label: string; seats: number; majority: number | null }> = {
  congreso: { elec: 2, ord: 1, label: 'Congreso', seats: 350, majority: 176 },
  // 208 senadores se eligen hoy; el resto los designan los parlamentos autonómicos.
  senado: { elec: 3, ord: 2, label: 'Senado', seats: 208, majority: null },
};

const NIGHT = 1;
const DAY = 0;

async function getJSON<T>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', signal });
  if (!r.ok) throw new Error(`la web de Interior respondió con error ${r.status}`);
  return r.json() as Promise<T>;
}

export const api = {
  catalog: (s?: AbortSignal) => getJSON<CatalogResponse>(`${BASE}/nomenclator/getPartidosColorAgrup`, s),
  /** Escrutinio de España con los ámbitos hijos de un nivel (30 = provincia, 70 = isla). */
  night: (c: ChamberId, level: 30 | 70, s?: AbortSignal) => {
    const { ord, elec } = CHAMBERS[c];
    return getJSON<ScopeResponse>(`${BASE}/scope/data/getScopeData/${SPAIN}/${ord}/${elec}/${NIGHT}/1/${level}`, s);
  },
  /** Un ámbito concreto, sin mapa. */
  scope: (c: ChamberId, scopeId: string, s?: AbortSignal) => {
    const { ord, elec } = CHAMBERS[c];
    return getJSON<ScopeResponse>(`${BASE}/scope/data/getScopeData/${scopeId}/${ord}/${elec}/${NIGHT}/0`, s);
  },
  /** Avances de participación (son los mismos para Congreso y Senado). */
  turnout: (s?: AbortSignal) => getJSON<ScopeResponse>(`${BASE}/scope/data/getScopeData/${SPAIN}/1/2/${DAY}/1/30`, s),
};
