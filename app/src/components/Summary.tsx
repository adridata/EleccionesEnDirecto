import { useState } from 'react';
import { CHAMBERS } from '../lib/api';
import { fmtInt, fmtPct, fmtSigned, partyInfo, type Catalog, type Mode, type Party, type PartyInfo, type Scope } from '../lib/model';
import type { ChamberId } from '../lib/types';
import { Hemicycle } from './Hemicycle';

export type RichParty = Party & { info: PartyInfo };

/** Partidos de 2023 adjuntos a una circunscripción para la vista previa (si ya se han descargado). */
export function ghostOf(s: Scope, chamber: ChamberId, cat: Catalog | null): RichParty[] | null {
  const g = (s as Scope & { ghostParties?: Party[] }).ghostParties;
  return g?.length ? rich({ ...s, parties: g }, chamber, cat) : null;
}

export function rich(s: Scope, chamber: ChamberId, cat: Catalog | null): RichParty[] {
  return s.parties
    .map(p => ({ ...p, info: partyInfo(cat, chamber, p.code, p.conv, s.nivel) }))
    .sort((a, b) => b.cargos - a.cargos || b.votos - a.votos);
}

export function Count({ s, mode }: { s: Scope; mode: Mode }) {
  const partDelta = s.participacion != null && s.prevPart ? s.participacion - s.prevPart : null;
  if (mode === 'y2023') {
    return (
      <section className="count" aria-label="Resultado de 2023">
        <div className="count-main">
          <span className="count-num year-num">2023</span>
          <span className="count-lbl">resultado oficial del 23 de julio</span>
        </div>
        <dl className="facts">
          <div><dt>Votos válidos</dt><dd>{fmtInt(s.validos)}</dd></div>
          <div><dt>Participación</dt><dd>{fmtPct(s.participacion)}</dd></div>
          <div><dt>En blanco</dt><dd>{fmtPct(s.pBlancos)}</dd></div>
          <div><dt>Nulos</dt><dd>{fmtPct(s.pNulos)}</dd></div>
        </dl>
        <p className="fine">La participación oficial incluye a los residentes en el extranjero, por eso es más baja que la de la noche electoral.</p>
      </section>
    );
  }
  return (
    <section className="count" aria-label="Estado del escrutinio">
      <div className="count-main">
        <span className="count-num">{fmtPct(s.mesasPct, s.mesasPct >= 99.995 || s.mesasPct === 0 ? 0 : 2)}</span>
        <span className="count-lbl">escrutado</span>
      </div>
      <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.mesasPct)}>
        <i style={{ width: `${Math.min(100, s.mesasPct)}%` }} />
      </div>
      <dl className="facts">
        <div><dt>Mesas</dt><dd>{s.numMesas ? `${fmtInt(s.mesas)} de ${fmtInt(s.numMesas)}` : '–'}</dd></div>
        <div>
          <dt>Participación</dt>
          <dd>
            {s.participacion != null && s.started ? fmtPct(s.participacion) : '–'}
            {partDelta != null && s.started ? <small className={partDelta >= 0 ? 'up' : 'down'}> {fmtSigned(partDelta, 2, ' pt')}</small> : null}
          </dd>
        </div>
        <div><dt>En blanco</dt><dd>{s.started ? fmtPct(s.pBlancos) : '–'}</dd></div>
        <div><dt>Nulos</dt><dd>{s.started ? fmtPct(s.pNulos) : '–'}</dd></div>
      </dl>
    </section>
  );
}

export function Seats({ s, parties, chamber, national, mode, ghost }: { s: Scope; parties: RichParty[]; chamber: ChamberId; national: boolean; mode: Mode; ghost?: RichParty[] | null }) {
  const total = s.seats || (national ? CHAMBERS[chamber].seats : 0);
  const assigned = parties.reduce((a, p) => a + p.cargos, 0);
  const majority = national ? CHAMBERS[chamber].majority : null;
  const noun = chamber === 'congreso' ? (total === 1 ? 'escaño' : 'escaños') : total === 1 ? 'senador' : 'senadores';
  // Vista previa: mientras no hay escrutinio, el hemiciclo enseña en tenue el reparto de 2023.
  const preview = mode === 'live' && assigned === 0 && !!ghost?.some(p => p.cargos > 0);
  const shown = preview ? ghost! : parties;
  const shownTotal = preview ? Math.max(total, ghost!.reduce((a, p) => a + p.cargos, 0)) : total;
  const leaders = shown.filter(p => p.cargos > 0).slice(0, 4);
  return (
    <section className={`seats-block${preview ? ' preview' : ''}`}>
      {preview ? <p className="preview-tag">Vista previa con el reparto de 2023</p> : null}
      <Hemicycle groups={shown.filter(p => p.cargos > 0).map(p => ({ color: p.info.color, n: p.cargos, label: p.info.siglas }))} total={shownTotal} majority={majority} />
      {leaders.length ? (
        <ol className="leaders">
          {leaders.map(p => (
            <li key={p.code} style={{ ['--pc' as string]: p.info.color }}>
              <span className="leader-n">{p.cargos}</span>
              <span className="leader-s">{p.info.siglas}</span>
            </li>
          ))}
        </ol>
      ) : null}
      <p className="seats-note">
        {preview
          ? `Hoy se reparten ${total} ${noun}. En cuanto llegue el escrutinio, esto se sustituye por los datos de hoy`
          : mode === 'y2023' ? `${total} ${noun} en 2023` : `${assigned} de ${total} ${noun} asignados`}
        {majority ? `. Mayoría absoluta: ${majority}` : ''}
        {chamber === 'senado' && national ? '. Los parlamentos autonómicos designan después al resto de la Cámara.' : ''}
      </p>
    </section>
  );
}

export function PartyList({ parties, started, chamber, mode }: { parties: RichParty[]; started: boolean; chamber: ChamberId; mode: Mode }) {
  const [all, setAll] = useState(false);
  if (!started) return <p className="empty">Todavía no hay votos escrutados.</p>;
  const main = parties.filter(p => p.cargos > 0 || p.pct >= 1);
  const rest = parties.filter(p => !(p.cargos > 0 || p.pct >= 1) && p.votos > 0);
  const shown = all ? [...main, ...rest] : main;
  const max = Math.max(1, ...parties.map(p => p.pct).filter(Number.isFinite));
  return (
    <section>
      <table className="parties">
        <thead>
          <tr>
            <th scope="col">Partido</th>
            <th scope="col" className="num">Votos</th>
            <th scope="col" className="num">{chamber === 'congreso' ? 'Escaños' : 'Electos'}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(p => {
            const ds = p.prev ? p.cargos - p.prev.cargos : null;
            const dp = p.prev && Number.isFinite(p.pct) ? p.pct - p.prev.pct : null;
            return (
              <tr key={p.code} style={{ ['--pc' as string]: p.info.color }}>
                <th scope="row" className="p-name">
                  <span className="p-siglas" title={p.info.nombre}>{p.info.siglas}</span>
                  <span className="p-bar" style={{ width: `${Number.isFinite(p.pct) ? (p.pct / max) * 100 : 0}%` }} />
                </th>
                <td className="num">
                  <span className="p-pct">{fmtPct(p.pct)}</span>
                  <span className="p-votes">{Number.isFinite(p.votos) ? fmtInt(p.votos) : null}{dp != null ? <span className={dp >= 0 ? 'up' : 'down'}> {fmtSigned(dp, 1, ' pt')}</span> : null}</span>
                </td>
                <td className="num">
                  <span className="p-seats">{p.cargos}</span>
                  {ds != null && ds !== 0 ? <span className={`p-delta ${ds > 0 ? 'up' : 'down'}`}>{ds > 0 ? `+${ds}` : `−${-ds}`}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rest.length ? (
        <button className="link-btn" onClick={() => setAll(a => !a)}>
          {all ? 'Ver solo los principales' : `Ver las otras ${rest.length} candidaturas`}
        </button>
      ) : null}
      <p className="fine">{mode === 'y2023' ? 'Fuente: resultados de 2023 que publica la propia API de Interior junto a los de hoy.' : 'Las diferencias se calculan sobre el resultado oficial de julio de 2023.'}</p>
    </section>
  );
}
