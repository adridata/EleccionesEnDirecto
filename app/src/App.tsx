import { useEffect, useMemo, useState } from 'react';
import { CHAMBERS } from './lib/api';
import { fmtTime, normalize, runChecks, type Scope } from './lib/model';
import { POLL_MS, useElection } from './lib/useElection';
import type { ChamberId } from './lib/types';
import { Count, PartyList, rich, Seats } from './components/Summary';
import { Territories } from './components/Territories';
import { Detail } from './components/Detail';
import { DataTab, Turnout } from './components/Extra';

type Tab = 'resumen' | 'territorios' | 'participacion' | 'datos';
const DEMO = new URLSearchParams(location.search).get('demo') === '2023';

function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const c = h.get('c') === 'senado' ? 'senado' : 'congreso';
  const t = (['resumen', 'territorios', 'participacion', 'datos'] as Tab[]).find(x => x === h.get('t')) ?? 'resumen';
  return { chamber: c as ChamberId, tab: t, sel: h.get('p') };
}

export default function App() {
  const init = readHash();
  const [chamber, setChamber] = useState<ChamberId>(init.chamber);
  const [tab, setTab] = useState<Tab>(init.tab);
  const [sel, setSel] = useState<string | null>(init.sel); // clave "nivel-codigo"

  // Necesitamos el scopeId de la circunscripción abierta para pedir su detalle (candidatos del Senado).
  const [detailId, setDetailId] = useState<string | null>(null);
  const el = useElection(chamber, chamber === 'senado' ? detailId : null);

  const nat = useMemo(() => (el.data ? normalize(el.data.nat, el.data.cur, DEMO) : null), [el.data]);
  const circs = useMemo(() => (el.data ? el.data.circs.map(c => normalize(c, el.data!.cur, DEMO)) : []), [el.data]);
  const selected: Scope | null = useMemo(() => {
    if (!sel) return null;
    const base = circs.find(c => `${c.nivel}-${c.key}` === sel) ?? null;
    if (!base || chamber !== 'senado' || !base.scopeId || DEMO) return base;
    const det = el.details[`senado:${base.scopeId}`];
    if (!det || base.candidates.length) return base;
    const d = normalize(det, el.data!.cur, false);
    return { ...base, candidates: d.candidates };
  }, [sel, circs, chamber, el.details, el.data]);

  useEffect(() => {
    setDetailId(selected?.scopeId && !selected.candidates.length ? selected.scopeId : null);
  }, [selected?.scopeId, selected?.candidates.length]);

  useEffect(() => {
    const p = new URLSearchParams();
    if (chamber !== 'congreso') p.set('c', chamber);
    if (tab !== 'resumen') p.set('t', tab);
    if (sel) p.set('p', sel);
    const h = p.toString();
    history.replaceState(null, '', location.pathname + location.search + (h ? `#${h}` : ''));
  }, [chamber, tab, sel]);

  const checks = useMemo(() => {
    if (!nat || !el.data) return null;
    const all = selected ? circs.map(c => (c.key === selected.key && c.nivel === selected.nivel ? selected : c)) : circs;
    return runChecks(chamber, nat, all, el.catalog, el.data.regress, DEMO);
  }, [nat, circs, selected, chamber, el.catalog, el.data]);

  const switchChamber = (c: ChamberId) => { setChamber(c); setSel(null); };
  const open = (s: Scope) => setSel(`${s.nivel}-${s.key}`);
  const goTab = (t: Tab) => { setTab(t); setSel(null); window.scrollTo(0, 0); };

  const updated = fmtTime(nat?.fecha ?? null);
  const parties = nat ? rich(nat, chamber, el.catalog) : [];
  const failing = checks?.filter(c => !c.ok).length ?? 0;

  return (
    <div className={`app ${chamber}`}>
      <header className="top">
        <div className="top-row">
          <h1>29-N <span>Generales</span></h1>
          <button className="refresh" onClick={() => el.refresh()} aria-label="Actualizar ahora" disabled={el.loading}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className={el.loading ? 'spin' : ''}>
              <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <p className="live" aria-live="polite">
          {DEMO ? (
            <>Demo con el provisional de 2023</>
          ) : el.error ? (
            <>Sin actualizar: {el.error}</>
          ) : nat?.started ? (
            <><i className="dot" aria-hidden="true" />En directo{updated ? `, datos de las ${updated}` : ''}</>
          ) : el.lastFetch ? (
            <><i className="dot idle" aria-hidden="true" />Esperando el escrutinio. Comprobado a las {el.lastFetch.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</>
          ) : (
            <>Conectando con Interior…</>
          )}
        </p>
        <div className="seg chamber" role="group" aria-label="Cámara">
          {(Object.keys(CHAMBERS) as ChamberId[]).map(c => (
            <button key={c} aria-pressed={chamber === c} onClick={() => switchChamber(c)} className={c}>{CHAMBERS[c].label}</button>
          ))}
        </div>
      </header>

      <main className="main">
        {el.data?.regress ? <p className="banner">La fuente ha enviado un escrutinio con menos mesas que el anterior. Se mantiene el dato previo hasta que se corrija.</p> : null}
        {!nat ? (
          <p className="empty">{el.error ? `No se pueden cargar los datos: ${el.error}. Se reintentará en ${POLL_MS / 1000} s.` : 'Cargando…'}</p>
        ) : selected ? (
          <Detail s={selected} chamber={chamber} cat={el.catalog} demo={DEMO} onBack={() => setSel(null)} />
        ) : tab === 'resumen' ? (
          <>
            {!nat.started ? (
              <p className="banner">
                El escrutinio empieza al cerrar los colegios. Interior publica los primeros datos hacia las 21:00 (hora peninsular), cuando cierra Canarias.
                Mientras tanto puedes ver la <button className="inline-link" onClick={() => goTab('participacion')}>participación</button>.
              </p>
            ) : null}
            <Count s={nat} />
            <Seats s={nat} parties={parties} chamber={chamber} national />
            <PartyList parties={parties} started={nat.started} chamber={chamber} />
          </>
        ) : tab === 'territorios' ? (
          <Territories circs={circs} chamber={chamber} cat={el.catalog} onOpen={open} />
        ) : tab === 'participacion' ? (
          <Turnout data={el.turnout} />
        ) : (
          <DataTab checks={checks} demo={DEMO} started={!!nat.started} />
        )}
      </main>

      <nav className="tabs" aria-label="Secciones">
        {([
          ['resumen', 'Resumen', 'M4 19h16M6 19v-6M10 19V8M14 19v-9M18 19V5'],
          ['territorios', chamber === 'congreso' ? 'Provincias' : 'Circunscr.', 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
          ['participacion', 'Participación', 'M8 7a3 3 0 1 0 0 .01M16 7a3 3 0 1 0 0 .01M3 20c0-3 2.5-5 5-5s5 2 5 5M11 20c0-3 2.5-5 5-5s5 2 5 5'],
          ['datos', 'Datos', 'M5 12l4 4L19 6'],
        ] as [Tab, string, string][]).map(([t, label, d]) => (
          <button key={t} aria-current={tab === t && !selected ? 'page' : undefined} onClick={() => goTab(t)}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>{label}</span>
            {t === 'datos' && failing ? <b className="badge" aria-label={`${failing} incidencias`}>{failing}</b> : null}
          </button>
        ))}
      </nav>
    </div>
  );
}
