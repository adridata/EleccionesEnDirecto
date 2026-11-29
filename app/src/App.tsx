import { useEffect, useMemo, useState } from 'react';
import { CHAMBERS } from './lib/api';
import { CUR_FALLBACK, fmtTime, normalize, runChecks, type Mode, type Scope } from './lib/model';
import { completeSenate, POLL_MS, SEN_PLACEHOLDER, useElection } from './lib/useElection';
import congresoProv from './data/congreso-provincias.json';
import type { ChamberId, RawScope } from './lib/types';
import { Count, PartyList, rich, Seats } from './components/Summary';
import { Territories } from './components/Territories';
import { SeatHunt } from './components/SeatHunt';
import { Detail } from './components/Detail';
import { DataTab, Turnout } from './components/Extra';
import { mediaHas, mediaScope, useMedia } from './lib/media';
import { Polls } from './components/Polls';
import congreso2023 from './data/congreso-2023.json';

type Tab = 'resumen' | 'territorios' | 'encuestas' | 'participacion' | 'datos';
type Pick = 'auto' | Mode;
const Q = new URLSearchParams(location.search);
const FORCE_2023 = Q.get('demo') === '2023' || Q.get('ver') === '2023';
const EMBED_2023 = congreso2023 as unknown as RawScope;
// Sin conexión con Interior la app no se queda en blanco: usa la estructura incluida (provincias, escaños, Senado).
type ProvRow = { codigo: string; nombre: string; nivel: number; numMesas: number; scopeId: string; escanos: number };
const OFFLINE_CIRCS: Record<ChamberId, RawScope[]> = {
  congreso: (congresoProv as { provincias: ProvRow[] }).provincias.map(p => ({
    codigo: p.codigo, nombre: p.nombre, nivel: p.nivel, numMesas: p.numMesas, id: { scopeId: p.scopeId, eleccion: 2 },
    convocatoria: '11-26', escrutinio: { cargos: p.escanos, partidos: [] },
  })),
  senado: completeSenate([]),
};

function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const c = h.get('c') === 'senado' ? 'senado' : 'congreso';
  const t = (['resumen', 'territorios', 'encuestas', 'participacion', 'datos'] as Tab[]).find(x => x === h.get('t')) ?? 'resumen';
  return { chamber: c as ChamberId, tab: t, sel: h.get('p') };
}

export default function App() {
  const init = readHash();
  const [chamber, setChamber] = useState<ChamberId>(init.chamber);
  const [tab, setTab] = useState<Tab>(init.tab);
  const [sel, setSel] = useState<string | null>(init.sel); // "nivel-codigo"
  const [pick, setPick] = useState<Pick>(FORCE_2023 ? 'y2023' : 'auto');
  const [terrView, setTerrView] = useState<'lista' | 'escanos'>(new URLSearchParams(location.hash.slice(1)).get('v') === 'escanos' ? 'escanos' : 'lista');
  const [detailId, setDetailId] = useState<string | null>(null);
  const el = useElection(chamber, detailId);
  const cur = el.data?.cur ?? CUR_FALLBACK;

  // Estado del directo (siempre, se vea lo que se vea).
  const liveNat = useMemo(() => (el.data ? normalize(el.data.nat, cur, 'live') : null), [el.data, cur]);
  const liveStarted = !!liveNat?.started;
  // Sin escrutinio todavía, la app enseña 2023; cuando empieza, cambia sola a hoy (salvo que elijas otra cosa).
  const media = useMedia();
  const hasMedia = !liveStarted && mediaHas(media, chamber);
  const mode: Mode = pick === 'auto' ? (liveStarted || hasMedia ? 'live' : 'y2023') : pick;

  const natRaw = el.data?.nat ?? (chamber === 'congreso' ? EMBED_2023 : SEN_PLACEHOLDER);
  // Sin datos reales de Interior (en el Senado, la app pinta una estructura de reserva cuando la API falla).
  const offline = !!el.error && (!el.data || el.data.nat === SEN_PLACEHOLDER);
  // Sin datos de Interior, «Hoy» usa lo que recoge el agente de los medios (marcado como no oficial).
  const prev2023 = useMemo(() => {
    const raw = chamber === 'congreso' ? EMBED_2023 : el.data?.nat;
    return raw ? normalize(raw, cur, 'y2023') : null;
  }, [chamber, el.data, cur]);
  const mediaNat = useMemo(() => (mode === 'live' && hasMedia ? mediaScope(media, chamber, el.catalog, cur, prev2023) : null), [mode, hasMedia, media, chamber, el.catalog, cur, prev2023]);
  const nat = useMemo(() => mediaNat ?? (natRaw ? normalize(natRaw, cur, mode) : null), [mediaNat, natRaw, cur, mode]);

  // 2023 por circunscripción: el mapa resumido omite partidos, así que se descarga el detalle completo de cada una.
  const rawCircs = el.data?.circs ?? OFFLINE_CIRCS[chamber];
  // Solo se descarga cuando hace falta: al abrir la lista de provincias o una provincia concreta.
  useEffect(() => {
    // Hace falta 2023 en la vista de 2023 y también en la vista previa de hoy, mientras no hay escrutinio.
    // Se espera a tener respuesta de Interior: sin ella no se sabe si hay escrutinio (ni se puede descargar nada).
    if (!el.data || (mode !== 'y2023' && liveStarted) || !rawCircs?.length) return;
    if (sel) {
      const one = rawCircs.filter(c => `${c.nivel}-${c.codigo}` === sel);
      if (one.length) el.ensure2023(chamber, one);
    } else if (tab === 'territorios') {
      el.ensure2023(chamber, rawCircs);
    }
  }, [mode, liveStarted, chamber, rawCircs, sel, tab, el.ensure2023, el.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const { circs, complete2023 } = useMemo(() => {
    const list = rawCircs ?? [];
    if (mode === 'live') {
      return {
        circs: list.map(c => {
          const sc = normalize(c, cur, 'live');
          const full = !liveStarted ? el.get2023(chamber, c) : null;
          return full ? { ...sc, ghostParties: normalize(full, cur, 'y2023').parties } : sc;
        }) as Scope[],
        complete2023: 0,
      };
    }
    let n = 0;
    const out = list.map(c => {
      const full = el.get2023(chamber, c);
      if (full) n++;
      return { ...normalize(full ?? c, cur, 'y2023'), partial: !full, blocked: !full && offline };
    });
    return { circs: out as Scope[], complete2023: n };
  }, [rawCircs, mode, cur, chamber, el.get2023, liveStarted, offline]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reparto de 2023 para la vista previa del hemiciclo nacional (solo en «Hoy» y sin escrutinio).
  const ghostNat = useMemo(() => {
    if (mode !== 'live' || liveStarted || mediaNat) return null;
    const raw = el.data?.nat ?? (chamber === 'congreso' ? EMBED_2023 : null);
    return raw ? rich(normalize(raw, cur, 'y2023'), chamber, el.catalog) : null;
  }, [mode, liveStarted, el.data, chamber, cur, el.catalog, mediaNat]);

  const selected: (Scope & { partial?: boolean }) | null = useMemo(() => {
    if (!sel) return null;
    const base = circs.find(c => `${c.nivel}-${c.key}` === sel) ?? null;
    if (!base || chamber !== 'senado' || !base.scopeId || mode !== 'live') return base;
    const det = el.details[`senado:${base.scopeId}`];
    if (!det || base.candidates.length) return base;
    return { ...base, candidates: normalize(det, cur, 'live').candidates };
  }, [sel, circs, chamber, el.details, mode, cur]);

  useEffect(() => {
    setDetailId(mode === 'live' && chamber === 'senado' && selected?.scopeId && !selected.candidates.length ? selected.scopeId : null);
  }, [mode, chamber, selected?.scopeId, selected?.candidates.length]);

  useEffect(() => {
    const p = new URLSearchParams();
    if (chamber !== 'congreso') p.set('c', chamber);
    if (tab !== 'resumen') p.set('t', tab);
    if (sel) p.set('p', sel);
    if (tab === 'territorios' && terrView === 'escanos') p.set('v', 'escanos');
    const h = p.toString();
    history.replaceState(null, '', location.pathname + location.search + (h ? `#${h}` : ''));
  }, [chamber, tab, sel, terrView]);

  const checks = useMemo(() => {
    if (!liveNat || !el.data) return null;
    const live = el.data.circs.map(c => normalize(c, cur, 'live'));
    const all = selected && mode === 'live' ? live.map(c => (c.key === selected.key && c.nivel === selected.nivel ? selected : c)) : live;
    return runChecks(chamber, liveNat, all, el.catalog, el.data.regress);
  }, [liveNat, el.data, el.catalog, selected, chamber, mode, cur]);

  const [toast, setToast] = useState<string | null>(null);
  const share = async () => {
    const url = location.origin + location.pathname;
    const data = { title: '29-N: Congreso y Senado', text: 'Resultados de 2023, encuestas y reparto de escaños del 29-N.', url };
    try {
      if (navigator.share) { await navigator.share(data); return; }
      await navigator.clipboard.writeText(url);
      setToast('Enlace copiado');
    } catch { /* el usuario canceló */ }
    window.setTimeout(() => setToast(null), 2500);
  };
  const switchChamber = (c: ChamberId) => { setChamber(c); setSel(null); };
  const open = (s: Scope) => setSel(`${s.nivel}-${s.key}`);
  const goTab = (t: Tab) => { setTab(t); setSel(null); window.scrollTo(0, 0); };

  const updated = fmtTime(liveNat?.fecha ?? null);
  const parties = nat ? rich(nat, chamber, el.catalog) : [];
  const failing = checks?.filter(c => !c.ok).length ?? 0;
  const total = rawCircs?.length ?? 0;

  return (
    <div className={`app ${chamber} mode-${mode}`}>
      <header className="top">
        <div className="top-row">
          <h1>29-N <span>Generales</span></h1>
          <button className="refresh share" onClick={share} aria-label="Compartir la web">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button className="refresh" onClick={() => el.refresh()} aria-label="Actualizar ahora" disabled={el.loading}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className={el.loading ? 'spin' : ''}>
              <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <p className="live" aria-live="polite">
          {el.error ? (
            <>Sin actualizar: {el.error}</>
          ) : liveStarted ? (
            <><i className="dot" aria-hidden="true" />Escrutinio de hoy en directo{updated ? `, datos de las ${updated}` : ''}</>
          ) : el.lastFetch ? (
            <><i className="dot idle" aria-hidden="true" />El escrutinio de hoy aún no ha empezado. Comprobado a las {el.lastFetch.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</>
          ) : (
            <>Conectando con Interior…</>
          )}
        </p>
        <div className="seg chamber" role="group" aria-label="Cámara">
          {(Object.keys(CHAMBERS) as ChamberId[]).map(c => (
            <button key={c} aria-pressed={chamber === c} onClick={() => switchChamber(c)} className={c}>{CHAMBERS[c].label}</button>
          ))}
        </div>
        <div className="seg year" role="group" aria-label="Qué resultados ver">
          <button aria-pressed={mode === 'live'} onClick={() => setPick('live')}>Hoy, 29-N</button>
          <button aria-pressed={mode === 'y2023'} onClick={() => setPick('y2023')} className="y2023">Elecciones de 2023</button>
        </div>
      </header>

      <main className="main">
        {mode === 'y2023' && (sel || tab === 'resumen' || tab === 'territorios') ? (
          <div className="stamp" role="note">
            <b>Resultados de 2023, no de hoy.</b> Generales del 23 de julio de 2023, resultado oficial tras el escrutinio general.
            {pick === 'auto' && !liveStarted && !offline ? ' La app cambiará sola al escrutinio de hoy en cuanto empiece (hacia las 21:00).' : ''}
          </div>
        ) : null}
        {mediaNat && !selected && (tab === 'resumen' || tab === 'encuestas') ? (
          <div className="stamp media" role="note">
            <b>Escrutinio según los medios, no oficial.</b>
            {media?.escrutado != null ? `Con el ${media.escrutado.toLocaleString('es-ES')} % escrutado` : 'Último dato'}{media?.hora ? `, a las ${media.hora}` : ''}.
            {' '}Lo recoge un agente cada media hora de lo que publican los medios, porque la web de Interior no deja leer sus datos desde otras webs.
            {media?.fuentes?.length ? (
              <span className="media-src"> Fuentes: {media.fuentes.filter(f => /^https:\/\//.test(f.url)).map((f, i) => (
                <span key={f.url}>{i ? ', ' : ''}<a href={f.url} target="_blank" rel="noopener noreferrer">{f.medio}</a></span>
              ))}.</span>
            ) : null}
            {media?.nota ? <span className="media-src"> {media.nota}</span> : null}
          </div>
        ) : null}
        {offline && !mediaNat && (sel || tab === 'resumen' || tab === 'territorios') ? (
          <p className="banner">
            <b>El escrutinio en directo no se puede ver aquí:</b> el Ministerio del Interior no permite que otras webs lean sus datos.
            Síguelo en la <a href="https://resultados.29neleccionesgenerales.es" target="_blank" rel="noopener noreferrer">web oficial de resultados</a>.
            Aquí tienes los resultados de 2023, cómo se reparte cada cámara y, desde las 20:00, las encuestas. La app lo sigue intentando cada 30 s por si cambia.
          </p>
        ) : null}
        {el.data?.regress && mode === 'live' ? <p className="banner">La fuente ha enviado un escrutinio con menos mesas que el anterior. Se mantiene el dato previo hasta que se corrija.</p> : null}
        {!nat ? (
          <p className="empty">{el.error ? `No se pueden cargar los datos: ${el.error}. Se reintentará en ${POLL_MS / 1000} s.` : 'Cargando…'}</p>
        ) : selected ? (
          <Detail s={selected} chamber={chamber} cat={el.catalog} mode={mode} partial={!!selected.partial} blocked={offline} onBack={() => setSel(null)} />
        ) : tab === 'resumen' ? (
          <>
            {mode === 'live' && !liveStarted && !mediaNat ? (
              <p className="banner">
                El escrutinio empieza al cerrar los colegios. Interior publica los primeros datos hacia las 21:00 (hora peninsular), cuando cierra Canarias.
                Mientras tanto puedes ver la <button className="inline-link" onClick={() => goTab('participacion')}>participación</button> o los <span className="nowrap"><button className="inline-link" onClick={() => setPick('y2023')}>resultados de 2023</button>.</span>
              </p>
            ) : null}
            {/* En pantallas anchas: hemiciclo a la izquierda y partidos a la derecha. */}
            <div className="overview">
              <div className="ov-main">
                {mode === 'y2023' && !nat.parties.length ? (
                  <p className="empty">El resultado de 2023 {chamber === 'senado' ? 'del Senado ' : ''}se lee de la API de Interior, que ahora no se puede consultar desde esta web.</p>
                ) : (
                  <Count s={nat} mode={mode} />
                )}
                <Seats s={nat} parties={parties} chamber={chamber} national mode={mode} ghost={ghostNat} />
              </div>
              <div className="ov-side">
                <PartyList parties={parties} started={nat.started} chamber={chamber} mode={mode} />
              </div>
            </div>
          </>
        ) : tab === 'territorios' ? (
          <>
            {mode === 'live' && !liveStarted && circs.some(c => (c as Scope & { ghostParties?: unknown[] }).ghostParties?.length) ? (
              <p className="fine progress-note">Vista previa: en tenue, los escaños que sacó cada partido en 2023. Se sustituyen por los de hoy en cuanto empiece el escrutinio.</p>
            ) : null}
            {mode === 'y2023' && offline && complete2023 < total ? (
              <p className="fine progress-note">El resultado de 2023 de cada provincia se descarga de la API de Interior, que no permite leerla desde esta web. El total nacional sí está incluido en la app.</p>
            ) : null}
            {mode === 'y2023' && !offline && total && complete2023 < total ? (
              <p className="fine progress-note">Descargando los resultados completos de 2023: {complete2023} de {total}. Solo hace falta una vez; luego quedan guardados en el móvil.</p>
            ) : null}
            <div className="seg small terr-switch" role="group" aria-label="Vista">
              <button aria-pressed={terrView === 'lista'} onClick={() => setTerrView('lista')}>{chamber === 'congreso' ? 'Provincias' : 'Circunscripciones'}</button>
              <button aria-pressed={terrView === 'escanos'} onClick={() => setTerrView('escanos')}>Escaños en juego</button>
            </div>
            {terrView === 'escanos' ? (
              <SeatHunt
                circs={circs}
                chamber={chamber}
                cat={el.catalog}
                onOpen={open}
                source={mode === 'y2023' ? 'los resultados oficiales de 2023' : `el escrutinio de hoy (${(liveNat?.mesasPct ?? 0).toLocaleString('es-ES', { maximumFractionDigits: 1 })} % escrutado)`}
              />
            ) : (
              <Territories circs={circs} chamber={chamber} cat={el.catalog} onOpen={open} />
            )}
          </>
        ) : tab === 'encuestas' ? (
          <>
            {chamber === 'senado' ? <p className="fine">Las encuestas predicen el Congreso; aquí se muestran siempre las del Congreso.</p> : null}
            <Polls live={chamber === 'congreso' && (liveStarted ? liveNat : mediaNat) ? rich((liveStarted ? liveNat : mediaNat)!, 'congreso', el.catalog) : []} liveStarted={chamber === 'congreso' && (liveStarted || !!mediaNat)} mesasPct={(liveStarted ? liveNat?.mesasPct : mediaNat?.mesasPct) ?? 0} cat={el.catalog} cur={cur} />
          </>
        ) : tab === 'participacion' ? (
          <Turnout data={el.turnout} />
        ) : (
          <DataTab checks={checks} started={liveStarted} />
        )}
      </main>

      <footer className="about">
        Web personal y no oficial, sin relación con el Ministerio del Interior. Los datos se leen de su web de resultados cuando lo permite; los resultados válidos son los que proclaman las juntas electorales.
      </footer>
      {toast ? <div className="toast" role="status">{toast}</div> : null}

      <nav className="tabs" aria-label="Secciones">
        {([
          ['resumen', 'Resumen', 'M4 19h16M6 19v-6M10 19V8M14 19v-9M18 19V5'],
          ['territorios', chamber === 'congreso' ? 'Provincias' : 'Circunscr.', 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
          ['encuestas', 'Encuestas', 'M4 20V10M9 20V4M14 20v-8M19 20v-5M3 20h18'],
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
