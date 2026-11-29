import { useEffect, useRef } from 'react';
import { dhondt, fmtInt, fmtPct, partyInfo, senateRace, type Catalog, type Mode, type Scope } from '../lib/model';
import type { ChamberId } from '../lib/types';
import { Count, ghostOf, PartyList, rich, Seats } from './Summary';

export function Detail({ s, chamber, cat, mode, partial, blocked, onBack }: { s: Scope; chamber: ChamberId; cat: Catalog | null; mode: Mode; partial: boolean; blocked: boolean; onBack: () => void }) {
  const parties = rich(s, chamber, cat);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus(); window.scrollTo(0, 0); }, [s.key]);
  return (
    <div className="detail">
      <div className="detail-head">
        <button className="back" onClick={onBack} aria-label="Volver a la lista">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <h2 ref={head} tabIndex={-1}>{s.name}</h2>
      </div>
      {mode === 'y2023' && partial ? <p className="banner">{blocked ? `El resultado de 2023 de ${s.name} no está disponible: Interior no permite leer su API desde esta web.` : `Descargando el resultado completo de 2023 de ${s.name}. Mientras tanto faltan los partidos que hoy no se presentan.`}</p> : null}
      <div className="overview">
        <div className="ov-main">
          <Count s={s} mode={mode} />
          <Seats s={s} parties={parties} chamber={chamber} national={false} mode={mode} ghost={ghostOf(s, chamber, cat)} />
          {chamber === 'congreso' ? <LastSeat s={s} chamber={chamber} cat={cat} live={mode === 'live'} /> : null}
        </div>
        <div className="ov-side">
          {chamber === 'senado' ? (mode === 'live' ? <SenateBallot s={s} cat={cat} /> : <p className="fine">De 2023 la API solo da los senadores por partido, no los votos de cada candidato.</p>) : null}
          <PartyList parties={parties} started={s.started} chamber={chamber} mode={mode} />
        </div>
      </div>
    </div>
  );
}

function LastSeat({ s, chamber, cat, live }: { s: Scope; chamber: ChamberId; cat: Catalog | null; live: boolean }) {
  if (!live || !s.started || !s.seats) return null;
  const dh = dhondt(s.parties, s.seats, s.validos);
  if (!dh.lastCode) return null;
  const conv = s.parties[0]?.conv ?? '';
  const last = partyInfo(cat, chamber, dh.lastCode, conv, s.nivel);
  const rivals = Object.entries(dh.need).sort((a, b) => a[1] - b[1]).slice(0, 2);
  return (
    <section className="lastseat">
      <h3>El último escaño</h3>
      <p>
        Ahora mismo es para <b style={{ color: last.color }}>{last.siglas}</b>.
      </p>
      <ul>
        {rivals.map(([code, n]) => {
          const i = partyInfo(cat, chamber, code, conv, s.nivel);
          return <li key={code}><b>{i.siglas}</b> se lo quitaría con unos {fmtInt(n)} votos más.</li>;
        })}
      </ul>
      <p className="fine">Cálculo propio con D'Hondt y barrera del 3 %, suponiendo que el resto no cambia.</p>
    </section>
  );
}

function SenateBallot({ s, cat }: { s: Scope; cat: Catalog | null }) {
  if (!s.started) return null;
  if (!s.candidates.length) {
    return <p className="fine ballot-wait">Cargando los candidatos de esta circunscripción…</p>;
  }
  const r = senateRace(s);
  const marks = s.seats === 4 ? 3 : s.seats === 3 ? 2 : 1;
  const conv = s.parties[0]?.conv ?? '';
  return (
    <section className="ballot" aria-label="Papeleta del Senado">
      <h3>Papeleta</h3>
      <p className="ballot-rule">Se eligen {s.seats}. Cada votante podía marcar hasta {marks}.</p>
      <ol>
        {r.sorted.map((c, i) => {
          const p = partyInfo(cat, 'senado', c.party, conv, s.nivel);
          return (
            <li key={c.code} className={c.elected ? 'in' : ''} style={{ ['--pc' as string]: p.color }}>
              <span className="box" aria-hidden="true">{c.elected ? '✕' : ''}</span>
              <span className="c-name">{c.name}<small>{p.siglas}</small></span>
              <span className="c-votes">{fmtInt(c.votos)}<small>{fmtPct(c.pct)}</small></span>
              {i === r.n - 1 && r.gap != null ? <span className="cut">Último electo. Le saca {fmtInt(r.gap)} votos al siguiente.</span> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
