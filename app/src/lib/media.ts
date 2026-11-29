import { useEffect, useState } from 'react';
import { CHAMBERS } from './api';
import { partyInfo, type Catalog, type Party, type Scope } from './model';
import type { ChamberId } from './types';

/**
 * Escrutinio según los medios de comunicación. Como la API de Interior no se puede leer desde otras webs,
 * un agente recoge cada media hora lo que publican los medios (con el % escrutado y los enlaces)
 * y lo deja en escrutinio-medios.json. No es oficial y se muestra siempre así.
 */
export interface MediaParty { siglas: string; agr?: string; escanos: number; voto?: number; votos?: number }
export interface MediaFile {
  actualizado?: string | null;
  hora?: string | null;
  escrutado?: number | null;
  participacion?: number | null;
  nota?: string;
  fuentes?: { medio: string; url: string }[];
  congreso?: { partidos: MediaParty[] } | null;
  senado?: { partidos: MediaParty[] } | null;
}

const REFRESH_MS = 60_000;
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9+]/g, '');

export function useMedia(): MediaFile | null {
  const [data, setData] = useState<MediaFile | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(`./escrutinio-medios.json?t=${Math.floor(Date.now() / REFRESH_MS)}`, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then((j: MediaFile | null) => { if (alive && j) setData(j); })
        .catch(() => {});
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    return () => { alive = false; window.clearInterval(id); };
  }, []);
  return data;
}

export const mediaHas = (m: MediaFile | null, c: ChamberId) => !!m?.[c]?.partidos?.length;

/** Convierte los datos de los medios en un ámbito nacional que la app ya sabe pintar. */
export function mediaScope(m: MediaFile | null, chamber: ChamberId, cat: Catalog | null, cur: string, prev2023: Scope | null): Scope | null {
  const list = m?.[chamber]?.partidos;
  if (!list?.length) return null;
  const byAgr = cat?.[CHAMBERS[chamber].elec]?.[cur]?.byAgr ?? {};
  const bySiglas = new Map<string, string>();
  for (const [agr, p] of Object.entries(byAgr)) if (!bySiglas.has(norm(p.siglas))) bySiglas.set(norm(p.siglas), agr);
  const prevBySiglas = new Map<string, { pct: number; cargos: number }>();
  for (const p of prev2023?.parties ?? []) {
    const s = norm(partyInfo(cat, chamber, p.code, p.conv, 1).siglas);
    if (!prevBySiglas.has(s)) prevBySiglas.set(s, { pct: p.pct, cargos: p.cargos });
  }
  const parties: Party[] = list.map(mp => {
    const agr = mp.agr && byAgr[mp.agr] ? mp.agr : bySiglas.get(norm(mp.siglas)) ?? `?${mp.siglas}`;
    return {
      code: agr, conv: cur, votos: mp.votos ?? NaN, pct: mp.voto ?? NaN, cargos: mp.escanos || 0,
      prev: prevBySiglas.get(norm(mp.siglas)) ?? null,
    };
  });
  return {
    key: '1', scopeId: null, name: 'España', nivel: 1, numMesas: 0, seats: CHAMBERS[chamber].seats,
    mesas: 0, mesasPct: m?.escrutado ?? 0, participacion: m?.participacion ?? null, prevPart: null, // la oficial de 2023 incluye el voto exterior: no es comparable
    validos: 0, blancos: 0, nulos: 0, votosPartidos: 0, pBlancos: NaN, pNulos: NaN,
    fecha: null, parties, candidates: [], started: true,
  };
}
