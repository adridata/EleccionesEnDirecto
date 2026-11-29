import type { CatalogResponse, Num, RawScope, ChamberId } from './types';
import { CHAMBERS } from './api';

export const PREV = '07-23';
export const CUR_FALLBACK = '11-26';

export const pro = (x: Num | unknown): number => {
  if (x == null) return 0;
  if (typeof x === 'number') return x;
  if (typeof x === 'boolean') return x ? 1 : 0;
  if (typeof x === 'object' && 'pro' in (x as object)) {
    const v = (x as { pro: unknown }).pro;
    return typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : 0;
  }
  return 0;
};
/** Valor definitivo (oficial). Se usa para los resultados de 2023. */
export const def = (x: Num | unknown): number =>
  x && typeof x === 'object' && 'def' in (x as object) && typeof (x as { def: unknown }).def === 'number' ? (x as { def: number }).def : pro(x);
const proStr = (x: unknown): string | null =>
  x && typeof x === 'object' && 'pro' in x ? String((x as { pro: unknown }).pro) : typeof x === 'string' ? x : null;

export const safeColor = (c?: string) => (c && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#8a8f98');

// ---------- catálogo ----------
export interface PartyInfo { siglas: string; nombre: string; color: string; agr: string }
type ConvCat = { byKey: Record<string, PartyInfo>; byAgr: Record<string, PartyInfo> };
export type Catalog = Record<number, Record<string, ConvCat>>;

export function buildCatalog(raw: CatalogResponse): Catalog {
  const out: Catalog = {};
  for (const el of raw.elecciones ?? []) {
    out[el.eleccion] = {};
    for (const [conv, v] of Object.entries(el.convocatoria ?? {})) {
      const byKey: Record<string, PartyInfo> = {};
      const byAgr: Record<string, PartyInfo> = {};
      for (const [k, p] of Object.entries(v.partidos ?? {})) {
        const info = { siglas: p.siglas, nombre: p.nombre, color: safeColor(p.color), agr: p.agrupacion };
        byKey[k] = info;
        if (!byAgr[p.agrupacion] || k === p.agrupacion) byAgr[p.agrupacion] = info;
      }
      out[el.eleccion][conv] = { byKey, byAgr };
    }
  }
  return out;
}

/** En el ámbito nacional los códigos son de agrupación; en circunscripciones, de candidatura. */
export function partyInfo(cat: Catalog | null, chamber: ChamberId, code: string, conv: string, nivel: number): PartyInfo {
  const c = cat?.[CHAMBERS[chamber].elec]?.[conv];
  const p = c ? (nivel === 1 ? c.byAgr[code] ?? c.byKey[code] : c.byKey[code] ?? c.byAgr[code]) : undefined;
  return p ?? { siglas: code.startsWith('?') ? code.slice(1) : `Candidatura ${code}`, nombre: '', color: '#8a8f98', agr: code };
}

// ---------- normalización ----------
export interface Party {
  code: string; conv: string; votos: number; pct: number; cargos: number;
  prev: { pct: number; cargos: number } | null;
}
export interface Candidate { code: string; name: string; party: string; votos: number; pct: number; elected: boolean }
export interface Scope {
  key: string; scopeId: string | null; name: string; nivel: number; numMesas: number; seats: number;
  mesas: number; mesasPct: number; participacion: number | null; prevPart: number | null;
  validos: number; blancos: number; nulos: number; votosPartidos: number; pBlancos: number; pNulos: number;
  fecha: string | null; parties: Party[]; candidates: Candidate[]; started: boolean;
}

const cleanName = (s?: string) => (s ?? '').trim();
export const titleCase = (s: string) =>
  s.toLocaleLowerCase('es').replace(/(^|[\s/(-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase('es'));

export type Mode = 'live' | 'y2023';

export function normalize(raw: RawScope, cur: string, mode: Mode): Scope {
  const e = raw.escrutinio ?? {};
  const base = {
    key: raw.codigo, scopeId: raw.id?.scopeId ?? null, name: titleCase(raw.nombre ?? ''), nivel: raw.nivel,
    numMesas: raw.numMesas ?? 0, seats: e.cargos ?? 0,
  };
  if (mode === 'live') {
    const parties = (e.partidos ?? []).filter(p => p.codigo !== '00').map(p => {
      const enf = (p.partidosEnfrentamiento ?? []).find(x => x.convocatoria === PREV);
      return {
        code: p.codigo, conv: cur, votos: pro(p.votos), pct: pro(p.porcentaje), cargos: pro(p.cargos),
        prev: enf ? { pct: def(enf.porcentaje), cargos: def(enf.cargos) } : null,
      };
    });
    const candidates = (e.candidaturas ?? []).map(c => ({
      code: c.codigo,
      name: [cleanName(c.nombre), cleanName(c.apellido1), cleanName(c.apellido2)].filter(Boolean).join(' '),
      party: c.partido?.codigo ?? '', votos: pro(c.votos), pct: pro(c.porcentaje), elected: pro(c.cargo) > 0,
    }));
    const mesas = pro(e.mesasEscrutadas);
    return {
      ...base, parties, candidates, mesas, mesasPct: pro(e.porcMesasEscrutadas),
      participacion: mesas > 0 ? pro(e.participacion) : null,
      prevPart: (e.escrutinioAnt ?? [])[0] ? pro(e.escrutinioAnt![0].participacion) : null,
      validos: pro(e.votosValidos), blancos: pro(e.votosBlancos), nulos: pro(e.votosNulos),
      votosPartidos: pro(e.votosPartidos), pBlancos: pro(e.porcVotosBlancos), pNulos: pro(e.porcVotosNulos),
      fecha: mesas > 0 ? proStr(e.fecha) : null, started: mesas > 0,
    };
  }
  // 2023: resultado oficial (valores «def») que la propia API trae como comparación.
  const a = (e.escrutinioAnt ?? []).find(x => x.convocatoria === PREV) ?? {};
  const seen = new Map<string, Party>();
  for (const p of e.partidos ?? []) for (const x of p.partidosEnfrentamiento ?? []) {
    if (x.convocatoria === PREV && !seen.has(x.codigo))
      seen.set(x.codigo, { code: x.codigo, conv: PREV, votos: def(x.votos), pct: def(x.porcentaje), cargos: def(x.cargos), prev: null });
  }
  const parties = [...seen.values()];
  const seats2023 = parties.reduce((acc, p) => acc + p.cargos, 0);
  return {
    ...base, seats: seats2023 || base.seats, parties, candidates: [], mesas: def(a.mesasEscrutadas), mesasPct: 100,
    participacion: def(a.participacion), prevPart: null,
    validos: def(a.votosValidos), blancos: def(a.votosBlancos), nulos: def(a.votosNulos),
    votosPartidos: def(a.votosPartidos), pBlancos: def(a.porcVotosBlancos), pNulos: def(a.porcVotosNulos),
    fecha: null, started: true,
  };
}

// ---------- D'Hondt (Congreso) ----------
export const THRESHOLD = 0.03;
export function dhondt(parties: { code: string; votos: number }[], seats: number, validos: number) {
  const min = THRESHOLD * validos;
  const res: Record<string, number> = Object.fromEntries(parties.map(p => [p.code, 0]));
  const elig = parties.filter(p => p.votos > 0 && p.votos >= min);
  if (!seats || !elig.length) return { seats: res, lastCode: null as string | null, need: {} as Record<string, number> };
  const qs: { code: string; q: number; votos: number }[] = [];
  for (const p of elig) for (let d = 1; d <= seats; d++) qs.push({ code: p.code, q: p.votos / d, votos: p.votos });
  // Empate de cocientes: gana quien tenga más votos (art. 163.1.d LOREG; el sorteo no se modela).
  qs.sort((x, y) => y.q - x.q || y.votos - x.votos);
  const win = qs.slice(0, seats);
  for (const w of win) res[w.code]++;
  const last = win[win.length - 1];
  const need: Record<string, number> = {};
  for (const p of parties) {
    if (p.code === last.code) continue;
    let n = Math.floor(last.q * ((res[p.code] ?? 0) + 1)) - p.votos + 1;
    if (p.votos < min) n = Math.max(n, Math.ceil(min) - p.votos);
    need[p.code] = Math.max(1, n);
  }
  return { seats: res, lastCode: last.code, need };
}

// ---------- Senado: voto limitado, salen los N candidatos más votados ----------
export function senateRace(s: Scope) {
  const sorted = [...s.candidates].sort((a, b) => b.votos - a.votos);
  const n = s.seats || s.candidates.filter(c => c.elected).length;
  const lastIn = sorted[n - 1];
  const firstOut = sorted[n];
  return { sorted, n, gap: lastIn && firstOut ? lastIn.votos - firstOut.votos : null, lastIn, firstOut };
}

// ---------- comprobaciones ----------
export interface Check { ok: boolean; text: string }

export function runChecks(chamber: ChamberId, nat: Scope, circs: Scope[], cat: Catalog | null, regress: boolean): Check[] | null {
  if (!nat.started) return null;
  const out: Check[] = [];
  const names = (xs: { name: string }[]) => xs.slice(0, 5).map(x => x.name).join(', ') + (xs.length > 5 ? '…' : '');
  const withData = circs.filter(s => s.mesas > 0);

  const bad1 = [nat, ...withData].filter(s => s.validos !== s.votosPartidos + s.blancos);
  out.push({ ok: !bad1.length, text: 'Votos válidos = votos a candidaturas + votos en blanco' + (bad1.length ? `. Falla en ${names(bad1)}` : '') });

  if (chamber === 'congreso') {
    const bad2 = withData.filter(s => s.parties.reduce((a, p) => a + p.votos, 0) !== s.votosPartidos);
    out.push({ ok: !bad2.length, text: 'La suma de votos de cada partido coincide con el total' + (bad2.length ? `. Falla en ${names(bad2)}` : '') });

    const bad3 = withData.filter(s => {
      if (!s.seats || !s.validos) return false;
      const dh = dhondt(s.parties, s.seats, s.validos);
      return s.parties.some(p => (dh.seats[p.code] ?? 0) !== p.cargos);
    });
    out.push({ ok: !bad3.length, text: "El reparto D'Hondt recalculado (barrera del 3 %) da los mismos escaños" + (bad3.length ? `. Difiere en ${names(bad3)}` : '') });
  } else {
    const withCands = withData.filter(s => s.candidates.length);
    const bad3 = withCands.filter(s => {
      const r = senateRace(s);
      const top = new Set(r.sorted.slice(0, r.n).map(c => c.code));
      return s.candidates.some(c => c.elected !== top.has(c.code)) && r.gap !== 0;
    });
    out.push({
      ok: !bad3.length,
      text: withCands.length
        ? `Los electos son los candidatos más votados (${withCands.length} circunscripciones con candidatos)` + (bad3.length ? `. Difiere en ${names(bad3)}` : '')
        : 'Los electos son los candidatos más votados: se comprueba al abrir cada circunscripción',
    });
  }

  // Suma territorial por agrupación = total nacional.
  const agg: Record<string, number> = {};
  for (const s of circs) for (const p of s.parties) {
    const a = partyInfo(cat, chamber, p.code, p.conv, s.nivel).agr;
    agg[a] = (agg[a] ?? 0) + p.cargos;
  }
  const natAgg: Record<string, number> = {};
  for (const p of nat.parties) { const a = partyInfo(cat, chamber, p.code, p.conv, 1).agr; natAgg[a] = (natAgg[a] ?? 0) + p.cargos; }
  const keys = [...new Set([...Object.keys(agg), ...Object.keys(natAgg)])].filter(k => (agg[k] ?? 0) !== (natAgg[k] ?? 0));
  out.push({
    ok: !keys.length,
    text: `Los ${chamber === 'congreso' ? 'escaños' : 'senadores'} de cada circunscripción suman el total nacional de cada partido` +
      (keys.length ? `. Difiere en ${keys.slice(0, 5).map(k => partyInfo(cat, chamber, k, nat.parties[0]?.conv ?? CUR_FALLBACK, 1).siglas).join(', ')}` : ''),
  });

  const total = nat.parties.reduce((a, p) => a + p.cargos, 0);
  const max = CHAMBERS[chamber].seats;
  out.push({ ok: total <= max, text: `${total} de ${max} ${chamber === 'congreso' ? 'escaños' : 'senadores'} asignados` });
  out.push({ ok: !regress, text: 'El número de mesas escrutadas nunca ha bajado entre actualizaciones' });
  return out;
}

// ---------- formato ----------
export const fmtInt = (n: number | null | undefined) => (n == null || isNaN(n) ? '–' : Math.round(n).toLocaleString('es-ES'));
export const fmtPct = (n: number | null | undefined, d = 2) =>
  n == null || isNaN(n) ? '–' : `${n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
export const fmtSigned = (n: number, d = 1, unit = '') =>
  `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })}${unit}`;
export const fmtTime = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(+d) ? null : d.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
};

// ---------- Escaños en juego: cuántos votos le faltan a un partido para ganar (o perder) un escaño ----------
/**
 * Se simula el reparto D'Hondt completo (con la barrera del 3 % sobre los votos válidos) sumando o restando votos
 * al partido y se busca el mínimo necesario. Se supone que los votos ganados vienen de la abstención (suben los
 * válidos), que los perdidos van a ella, y que los demás partidos no cambian. Los empates no se modelan.
 */
export function seatMargins(parties: { code: string; votos: number }[], seats: number, validos: number, code: string) {
  const me = parties.find(p => p.code === code);
  if (!me || !seats || !(me.votos >= 0)) return null;
  const alloc = (delta: number) => dhondt(parties.map(p => (p.code === code ? { ...p, votos: p.votos + delta } : p)), seats, validos + delta).seats;
  const base = dhondt(parties, seats, validos).seats;
  const s = base[code] ?? 0;
  const changed = (a: Record<string, number>, sign: 1 | -1) =>
    Object.keys(a).find(k => k !== code && sign * ((a[k] ?? 0) - (base[k] ?? 0)) > 0) ?? null;

  let gain: { votes: number; from: string | null } | null = null;
  if (s < seats) {
    // Búsqueda exponencial y después binaria del mínimo de votos que da un escaño más.
    let hi = 1;
    while ((alloc(hi)[code] ?? 0) <= s && hi < 1e9) hi *= 2;
    let lo = hi > 1 ? hi / 2 : 0;
    while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if ((alloc(mid)[code] ?? 0) > s) hi = mid; else lo = mid; }
    if ((alloc(hi)[code] ?? 0) > s) gain = { votes: hi, from: changed(alloc(hi), -1) };
  }
  let lose: { votes: number; to: string | null } | null = null;
  if (s > 0) {
    // Máximo de votos que puede perder sin bajar de escaños.
    if ((alloc(-me.votos)[code] ?? 0) >= s) lose = { votes: me.votos, to: null };
    else {
      let lo = 0, hi = me.votos;
      while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if ((alloc(-mid)[code] ?? 0) >= s) lo = mid; else hi = mid; }
      lose = { votes: lo, to: changed(alloc(-hi), 1) };
    }
  }
  return { seats: s, votos: me.votos, gain, lose };
}
