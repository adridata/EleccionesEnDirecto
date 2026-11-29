import { useEffect, useMemo, useState } from 'react';
import { fmtInt, fmtPct, type Catalog } from '../lib/model';
import type { RichParty } from './Summary';
import { Hemicycle } from './Hemicycle';

/**
 * Media ponderada de encuestas: cada una pesa la mitad por cada semana de antigüedad respecto al día de la votación
 * y algo más si tiene más muestra (con tope, para que una muestra enorme no lo domine todo).
 */
const ELECTION_DAY = Date.parse('2026-11-29T00:00:00Z');
const HALF_LIFE_DAYS = 7;
const pollWeight = (p: { publicada: string; muestra?: number }) => {
  const t = Date.parse(p.publicada);
  const age = Number.isFinite(t) ? Math.max(0, (ELECTION_DAY - t) / 864e5) : 14;
  const n = p.muestra ?? 1000;
  return Math.pow(0.5, age / HALF_LIFE_DAYS) * Math.min(2, Math.max(0.6, Math.sqrt(n / 1000)));
};

/**
 * Antes había aquí un bloqueo horario por el art. 69.7 LOREG (difusión de sondeos por medios de comunicación
 * hasta el cierre de los colegios). Adri decidió abrir las previsiones: es una web personal, no un medio.
 */
export const EMBARGO_END = 0;
const REFRESH_MS = 60_000;

export interface PollParty { siglas: string; agr?: string; escanos: number | [number, number]; voto?: number }
export interface Poll {
  id: string; medio: string; encuestadora: string; tipo: 'encuesta' | 'pie de urna' | 'tracking' | string;
  publicada: string; campo?: string; muestra?: number; fuente?: string; verificada?: boolean; partidos: PollParty[];
}
interface PollFile { actualizado?: string; encuestas?: Poll[] }

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9+]/g, '');
const range = (e: PollParty['escanos']): [number, number] => (Array.isArray(e) ? [Math.min(...e), Math.max(...e)] : [e, e]);
const mid = (e: PollParty['escanos']) => { const [a, b] = range(e); return (a + b) / 2; };
const safeUrl = (u?: string) => (u && /^https:\/\//.test(u) ? u : null);
const fmtDate = (d: string) => {
  const t = new Date(d);
  return isNaN(+t) ? d : t.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
};

function usePolls(enabled: boolean) {
  const [data, setData] = useState<PollFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () =>
      fetch(`./encuestas.json?t=${Math.floor(Date.now() / REFRESH_MS)}`, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : Promise.reject(new Error(`error ${r.status}`))))
        .then((j: PollFile) => { if (alive) { setData(j); setError(null); } })
        .catch(() => { if (alive) setError('No se ha podido cargar el fichero de encuestas.'); });
    load();
    const id = window.setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    return () => { alive = false; window.clearInterval(id); };
  }, [enabled]);
  return { data, error };
}

export function Polls({ live, liveStarted, mesasPct, cat, cur }: { live: RichParty[]; liveStarted: boolean; mesasPct: number; cat: Catalog | null; cur: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 15_000); return () => window.clearInterval(id); }, []);
  const open = now >= EMBARGO_END;
  const { data, error } = usePolls(open);

  // Siglas de la encuesta → agrupación oficial (para el color y para comparar con el resultado).
  const resolve = useMemo(() => {
    const byAgr = cat?.[2]?.[cur]?.byAgr ?? {};
    const bySiglas = new Map<string, { agr: string; color: string; siglas: string }>();
    for (const [agr, p] of Object.entries(byAgr)) if (!bySiglas.has(norm(p.siglas))) bySiglas.set(norm(p.siglas), { agr, color: p.color, siglas: p.siglas });
    return (pp: PollParty) => {
      if (pp.agr && byAgr[pp.agr]) return { agr: pp.agr, color: byAgr[pp.agr].color };
      const hit = bySiglas.get(norm(pp.siglas));
      return hit ? { agr: hit.agr, color: hit.color } : { agr: `?${norm(pp.siglas)}`, color: '#8a8f98' };
    };
  }, [cat, cur]);

  const polls = useMemo(() => (data?.encuestas ?? []).filter(p => Array.isArray(p.partidos) && p.partidos.length), [data]);

  const rows = useMemo(() => {
    const parties = new Map<string, { siglas: string; color: string; agr: string; items: { poll: Poll; r: [number, number]; voto?: number }[] }>();
    for (const poll of polls) for (const pp of poll.partidos) {
      const { agr, color } = resolve(pp);
      const row = parties.get(agr) ?? { siglas: pp.siglas, color, agr, items: [] };
      row.items.push({ poll, r: range(pp.escanos), voto: pp.voto });
      parties.set(agr, row);
    }
    const actual = new Map(live.map(p => [p.code, p.cargos]));
    return [...parties.values()]
      .map(r => {
        const wsum = r.items.reduce((a, i) => a + pollWeight(i.poll), 0);
        const avg = r.items.reduce((a, i) => a + pollWeight(i.poll) * (i.r[0] + i.r[1]) / 2, 0) / wsum;
        const withVote = r.items.filter(i => i.voto != null);
        const vw = withVote.reduce((a, i) => a + pollWeight(i.poll), 0);
        const avgVote = vw ? withVote.reduce((a, i) => a + pollWeight(i.poll) * (i.voto as number), 0) / vw : null;
        const minSeat = Math.min(...r.items.map(i => i.r[0])), maxSeat = Math.max(...r.items.map(i => i.r[1]));
        const act = liveStarted ? actual.get(r.agr) ?? 0 : null;
        // Escala ampliada por partido: de un poco menos del mínimo a un poco más del máximo.
        const vals = [...r.items.flatMap(i => i.r), ...(act != null ? [act] : [])];
        const pad = Math.max(3, Math.round((Math.max(...vals) - Math.min(...vals)) * 0.15));
        const lo = Math.max(0, Math.min(...vals) - pad), hi = Math.max(...vals) + pad;
        return { ...r, avg, avgVote, minSeat, maxSeat, actual: act, lo, hi };
      })
      .sort((a, b) => b.avg - a.avg);
  }, [polls, resolve, live, liveStarted]);


  // La media, redondeada; los escaños que faltan hasta 350 son de partidos que las encuestas no detallan.
  const average = useMemo(() => {
    const main = rows.map(r => ({ agr: r.agr, siglas: r.siglas, color: r.color, seats: Math.round(r.avg), min: r.minSeat, max: r.maxSeat, vote: r.avgVote, n: r.items.length }));
    const used = main.reduce((a, m) => a + m.seats, 0);
    return { main, rest: Math.max(0, 350 - used) };
  }, [rows]);

  const ranking = useMemo(() => {
    if (!liveStarted) return [];
    const actual = new Map(live.map(p => [p.code, p.cargos]));
    const list: { poll: Pick<Poll, 'id' | 'encuestadora' | 'medio'>; mae: number; n: number; isAvg?: boolean }[] = polls.map(poll => {
      const errs = poll.partidos.map(pp => Math.abs(mid(pp.escanos) - (actual.get(resolve(pp).agr) ?? 0)));
      return { poll, mae: errs.reduce((a, b) => a + b, 0) / errs.length, n: errs.length };
    });
    if (average.main.length) {
      const errs = average.main.map(m => Math.abs(m.seats - (actual.get(m.agr) ?? 0)));
      list.push({ poll: { id: 'media', encuestadora: 'Media de las encuestas', medio: '' }, mae: errs.reduce((a, b) => a + b, 0) / errs.length, n: errs.length, isAvg: true });
    }
    return list.sort((a, b) => a.mae - b.mae);
  }, [polls, live, liveStarted, resolve, average]);

  if (!open) {
    return (
      <section className="polls">
        <div className="stamp" role="note">
          <b>Las encuestas se publican a partir de las 20:00.</b>
          La ley electoral (art. 69.7 de la LOREG) prohíbe publicar o reproducir sondeos desde cinco días antes de la votación hasta que cierran los colegios.
          A las 20:00 aparecerán aquí las previsiones que publicaron los periódicos y el CIS antes de la votación, y podrás compararlas con el resultado.
        </div>
      </section>
    );
  }
  if (!polls.length) {
    return (
      <section className="polls">
        <p className="empty">{error ?? 'Todavía no hay encuestas cargadas. Esta pestaña se actualiza sola cada minuto.'}</p>
        <p className="fine">Las encuestas se leen del fichero <code>encuestas.json</code> de la web, que se puede editar desde GitHub.</p>
      </section>
    );
  }

  return (
    <section className="polls">
      <h2 className="sec">Media de las encuestas</h2>
      <div className="poll-avg">
        <Hemicycle groups={average.main.filter(m => m.seats > 0).map(m => ({ color: m.color, n: m.seats, label: m.siglas }))} total={350} majority={176} />
        <ol className="leaders avg-leaders">
          {average.main.map(m => (
            <li key={m.agr} style={{ ['--pc' as string]: m.color }}>
              <span className="leader-n">{m.seats}</span>
              <span className="leader-s">{m.siglas}</span>
              <span className="avg-range">{m.min === m.max ? `${m.min}` : `${m.min}–${m.max}`}{m.vote != null ? `, ${fmtPct(m.vote, 1)}` : ''}</span>
            </li>
          ))}
          {average.rest ? (
            <li className="avg-rest">
              <span className="leader-n">{average.rest}</span>
              <span className="leader-s">Resto</span>
              <span className="avg-range">otros partidos</span>
            </li>
          ) : null}
        </ol>
        <p className="fine">
          Media ponderada de {polls.length} encuestas: cada una pesa la mitad por cada semana de antigüedad y algo más si tiene más entrevistas.
          Debajo de cada cifra, el rango entre la encuesta más baja y la más alta. Las encuestas recogidas solo detallan PP, PSOE y Vox; el resto de escaños son de los demás partidos.
          Es una estimación aproximada, no una encuesta.
        </p>
      </div>

      <h2 className="sec">Lo que predecía cada encuesta ({polls.length})</h2>
      <p className="fine polls-legend">
        Cada barra es la horquilla de una encuesta; la marca es la media.
        {liveStarted ? ` La línea negra es el escrutinio de hoy (${fmtPct(mesasPct, 1)} escrutado).` : ''}
      </p>
      <div className="strips">
        {rows.map(r => (
          <div className="strip" key={r.agr} style={{ ['--pc' as string]: r.color }}>
            <div className="strip-head">
              <span className="strip-siglas">{r.siglas}</span>
              <span className="strip-avg">media {r.avg.toLocaleString('es-ES', { maximumFractionDigits: 0 })}</span>
              {r.actual != null ? <span className="strip-actual">hoy {r.actual}</span> : null}
            </div>
            <div className="strip-track" aria-hidden="true">
              {r.items.map(({ poll, r: [a, b] }) => (
                <div className="strip-row" key={poll.id}>
                  <span className="strip-label">{poll.encuestadora}</span>
                  <span className="strip-bar-area">
                    <i className="strip-bar" style={{ left: `${((a - r.lo) / (r.hi - r.lo)) * 100}%`, width: `max(6px, ${((b - a) / (r.hi - r.lo)) * 100}%)`, marginLeft: a === b ? '-3px' : undefined }} />
                  </span>
                </div>
              ))}
              <span className="strip-mean" style={{ left: `calc(var(--lab) + (100% - var(--lab)) * ${(r.avg - r.lo) / (r.hi - r.lo)})` }} />
              {r.actual != null ? <span className="strip-real" style={{ left: `calc(var(--lab) + (100% - var(--lab)) * ${(r.actual - r.lo) / (r.hi - r.lo)})` }} /> : null}
            </div>
            <div className="strip-axis" aria-hidden="true"><span>{r.lo}</span><span>{r.hi}</span></div>
            <p className="sr">
              {r.siglas}: {r.items.map(i => `${i.poll.encuestadora} ${i.r[0] === i.r[1] ? i.r[0] : `${i.r[0]} a ${i.r[1]}`}`).join('; ')}.
              {r.actual != null ? ` Hoy: ${r.actual}.` : ''}
            </p>
          </div>
        ))}
      </div>

      {ranking.length ? (
        <>
          <h2 className="sec">Quién se acerca más</h2>
          <ol className="rank">
            {ranking.map(x => (
              <li key={x.poll.id} className={x.isAvg ? 'is-avg' : undefined}>
                <span>{x.poll.encuestadora} <small>{x.poll.medio}</small></span>
                <b>{x.mae.toLocaleString('es-ES', { maximumFractionDigits: 1 })} esc.</b>
              </li>
            ))}
          </ol>
          <p className="fine">Error medio por partido, comparando el centro de cada horquilla con el escrutinio actual. Cambia hasta que acabe el recuento.</p>
        </>
      ) : null}

      <h2 className="sec">Las encuestas</h2>
      <ul className="poll-cards">
        {polls.map(p => {
          const url = safeUrl(p.fuente);
          return (
            <li key={p.id} className="poll-card">
              <div className="poll-top">
                <b>{p.encuestadora}</b>
                <span className={`poll-kind ${p.tipo === 'pie de urna' ? 'exit' : ''}`}>{p.tipo === 'pie de urna' ? 'A pie de urna' : p.tipo === 'tracking' ? 'Tracking' : 'Encuesta'}</span>
              </div>
              <p className="poll-meta">
                {p.medio}. Publicada el {fmtDate(p.publicada)}
                {p.campo ? `, trabajo de campo ${p.campo}` : ''}
                {p.muestra ? `, ${fmtInt(p.muestra)} entrevistas` : ''}.
              </p>
              <ul className="poll-parties">
                {p.partidos.map(pp => {
                  const { color } = resolve(pp);
                  const [a, b] = range(pp.escanos);
                  return (
                    <li key={pp.siglas} style={{ ['--pc' as string]: color }}>
                      <span className="pp-s">{pp.siglas}</span>
                      <span className="pp-e">{a === b ? a : `${a}–${b}`}</span>
                      {pp.voto != null ? <span className="pp-v">{fmtPct(pp.voto, 1)}</span> : null}
                    </li>
                  );
                })}
              </ul>
              <p className="poll-src">
                {url ? <a href={url} target="_blank" rel="noopener noreferrer">Ver la fuente</a> : 'Sin enlace a la fuente'}
                {p.verificada === false ? '. Dato tomado de otro medio que la cita, sin contrastar con el original.' : ''}
              </p>
            </li>
          );
        })}
      </ul>
      {data?.actualizado ? <p className="fine">Fichero actualizado: {data.actualizado}.</p> : null}
    </section>
  );
}
