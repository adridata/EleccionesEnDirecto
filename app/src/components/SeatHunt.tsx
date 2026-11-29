import { useMemo, useState } from 'react';
import { fmtInt, partyInfo, seatMargins, type Catalog, type Scope } from '../lib/model';
import type { ChamberId } from '../lib/types';

/**
 * Escaños en juego: para el partido elegido, dónde está más cerca de ganar un escaño (y cuántos votos le faltan)
 * y dónde tiene un escaño en riesgo. Necesita los votos de todos los partidos en cada provincia.
 */
export function SeatHunt({ circs, chamber, cat, onOpen, source }: { circs: Scope[]; chamber: ChamberId; cat: Catalog | null; onOpen: (s: Scope) => void; source: string }) {
  const usable = useMemo(() => circs.filter(c => c.seats > 0 && c.validos > 0 && c.parties.some(p => p.votos > 0)), [circs]);

  // Partidos agrupados a nivel nacional (una misma agrupación puede tener siglas distintas por provincia).
  const options = useMemo(() => {
    const agg = new Map<string, { agr: string; siglas: string; color: string; votos: number }>();
    for (const c of usable) for (const p of c.parties) {
      const i = partyInfo(cat, chamber, p.code, p.conv, c.nivel);
      // Nombre nacional de la agrupación (no el regional: «PSOE», no «PSdeG-PSOE»).
      const nat = partyInfo(cat, chamber, i.agr, p.conv, 1);
      const o = agg.get(i.agr) ?? { agr: i.agr, siglas: nat.siglas.startsWith('Candidatura') ? i.siglas : nat.siglas, color: nat.color, votos: 0 };
      o.votos += p.votos || 0;
      agg.set(i.agr, o);
    }
    const all = [...agg.values()].reduce((t, o) => t + o.votos, 0);
    return [...agg.values()].filter(o => o.votos >= 0.005 * all).sort((a, b) => b.votos - a.votos).slice(0, 14);
  }, [usable, cat, chamber]);

  const [sel, setSel] = useState<string | null>(null);
  const current = sel && options.some(o => o.agr === sel) ? sel : options[0]?.agr ?? null;

  const rows = useMemo(() => {
    if (!current) return [];
    return usable.flatMap(c => {
      const mine = c.parties.filter(p => partyInfo(cat, chamber, p.code, p.conv, c.nivel).agr === current).sort((a, b) => b.votos - a.votos)[0];
      if (!mine || !(mine.votos > 0)) return [];
      const r = seatMargins(c.parties, c.seats, c.validos, mine.code);
      if (!r) return [];
      const name = (code: string | null) => (code ? partyInfo(cat, chamber, code, mine.conv, c.nivel).siglas : null);
      return [{ c, ...r, fromName: name(r.gain?.from ?? null), toName: name(r.lose?.to ?? null) }];
    });
  }, [usable, current, cat, chamber]);

  if (chamber === 'senado') {
    return <p className="empty">En el Senado no hay reparto proporcional: salen los candidatos más votados. Mira la papeleta de cada circunscripción.</p>;
  }
  if (!usable.length) {
    return (
      <section className="hunt">
        <p className="empty">Para calcularlo hacen falta los votos de cada partido en cada provincia, y ahora la app no los tiene.</p>
        <p className="fine">
          La API de Interior no deja leerlos desde esta web, y lo que recoge el agente de los medios son solo totales nacionales.
          Funcionará en cuanto haya datos por provincia: los resultados de 2023 o los ficheros oficiales que publica Interior.
        </p>
      </section>
    );
  }

  const gains = rows.filter(r => r.gain).sort((a, b) => a.gain!.votes - b.gain!.votes).slice(0, 12);
  const risks = rows.filter(r => r.lose && r.seats > 0).sort((a, b) => a.lose!.votes - b.lose!.votes).slice(0, 12);
  const total = rows.reduce((a, r) => a + r.seats, 0);
  const sel0 = options.find(o => o.agr === current);

  return (
    <section className="hunt">
      <div className="hunt-pick" role="group" aria-label="Partido">
        {options.map(o => (
          <button key={o.agr} aria-pressed={o.agr === current} onClick={() => setSel(o.agr)} style={{ ['--pc' as string]: o.color }}>
            {o.siglas}
          </button>
        ))}
      </div>
      <p className="fine hunt-src">
        Con {source}. {sel0 ? `${sel0.siglas} suma ${total} escaños en ${usable.length} provincias con datos.` : ''}
      </p>

      <div className="hunt-cols">
        <div>
          <h2 className="sec">Dónde está más cerca de ganar un escaño</h2>
          <ol className="hunt-list">
            {gains.map(r => (
              <li key={r.c.key}>
                <button onClick={() => onOpen(r.c)}>
                  <span className="hl-name">{r.c.name} <small>{r.seats} de {r.c.seats}</small></span>
                  <span className="hl-num">+{fmtInt(r.gain!.votes)}</span>
                  <span className="hl-sub">
                    votos más ({fmtInt((r.gain!.votes / Math.max(1, r.votos)) * 100)} % de los que tiene)
                    {r.fromName ? `; se lo quitaría a ${r.fromName}` : ''}
                  </span>
                </button>
              </li>
            ))}
            {!gains.length ? <li className="empty">No hay escaños a su alcance en las provincias con datos.</li> : null}
          </ol>
        </div>
        <div>
          <h2 className="sec">Escaños que tiene más en riesgo</h2>
          <ol className="hunt-list">
            {risks.map(r => (
              <li key={r.c.key}>
                <button onClick={() => onOpen(r.c)}>
                  <span className="hl-name">{r.c.name} <small>{r.seats} de {r.c.seats}</small></span>
                  <span className="hl-num down">−{fmtInt(r.lose!.votes + 1)}</span>
                  <span className="hl-sub">votos menos y lo pierde{r.toName ? `, en favor de ${r.toName}` : ''}</span>
                </button>
              </li>
            ))}
            {!risks.length ? <li className="empty">No tiene escaños en las provincias con datos.</li> : null}
          </ol>
        </div>
      </div>
      <p className="fine">
        Cálculo propio con D'Hondt y la barrera del 3 %: se suman o restan votos solo a este partido (que vendrían o irían a la abstención)
        y el resto se deja igual. En la realidad los votos se mueven entre partidos, así que es una referencia, no una predicción.
      </p>
    </section>
  );
}
