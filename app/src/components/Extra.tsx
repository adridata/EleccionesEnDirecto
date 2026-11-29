import { useMemo, useState } from 'react';
import { ORIGIN } from '../lib/api';
import { fmtPct, fmtSigned, pro, titleCase, type Check } from '../lib/model';
import type { RawAvance, ScopeResponse } from '../lib/types';

function rows(av?: RawAvance[] | null) {
  return (av ?? []).map(a => {
    const now = pro(a.participacion);
    const prev = (a.avancesAnt ?? [])[0] ? pro(a.avancesAnt![0].participacion) : null;
    const has = pro(a.mesas) > 0 || now > 0;
    return { hora: a.hora, now: has ? now : null, prev, d: has && prev != null ? now - prev : null };
  });
}

export function Turnout({ data }: { data: ScopeResponse | null }) {
  const [sort, setSort] = useState<'name' | 'delta'>('name');
  const nat = rows(data?.scope?.avances?.avances);
  const provs = useMemo(() => {
    const list = (data?.mapa ?? []).map(m => ({ name: titleCase(m.nombre), r: rows(m.avances?.avances) }));
    const lastD = (x: { r: ReturnType<typeof rows> }) => [...x.r].reverse().find(r => r.d != null)?.d ?? -Infinity;
    return sort === 'name' ? list.sort((a, b) => a.name.localeCompare(b.name, 'es')) : list.sort((a, b) => lastD(b) - lastD(a));
  }, [data, sort]);
  if (!nat.length) return <p className="empty">Los avances de participación aún no están disponibles.</p>;
  const hours = nat.map(r => r.hora);
  return (
    <section>
      <h2 className="sec">Participación en España</h2>
      <div className="turn-cards">
        {nat.map(r => (
          <div key={r.hora} className="turn-card">
            <span className="turn-h">A las {r.hora}</span>
            <span className="turn-v">{r.now != null ? fmtPct(r.now) : 'Pendiente'}</span>
            <span className="turn-p">
              En 2023: {fmtPct(r.prev)}
              {r.d != null ? <b className={r.d >= 0 ? 'up' : 'down'}> {fmtSigned(r.d, 2, ' pt')}</b> : null}
            </span>
          </div>
        ))}
      </div>
      <div className="sec-row">
        <h2 className="sec">Por provincia</h2>
        <div className="seg small" role="group" aria-label="Ordenar">
          <button aria-pressed={sort === 'name'} onClick={() => setSort('name')}>A–Z</button>
          <button aria-pressed={sort === 'delta'} onClick={() => setSort('delta')}>Más subida</button>
        </div>
      </div>
      <table className="turn-table">
        <thead><tr><th scope="col">Provincia</th>{hours.map(h => <th key={h} scope="col" className="num">{h}</th>)}</tr></thead>
        <tbody>
          {provs.map(p => (
            <tr key={p.name}>
              <th scope="row">{p.name}</th>
              {p.r.map(r => (
                <td key={r.hora} className="num">
                  {r.now != null ? fmtPct(r.now, 1) : '–'}
                  {r.d != null ? <small className={r.d >= 0 ? 'up' : 'down'}>{fmtSigned(r.d, 1)}</small> : <small>{fmtPct(r.prev, 1)}</small>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fine">Debajo de cada dato, la diferencia con 2023 (o el dato de 2023 si aún no hay avance).</p>
    </section>
  );
}

export function DataTab({ checks, demo, started }: { checks: Check[] | null; demo: boolean; started: boolean }) {
  return (
    <section className="data-tab">
      <h2 className="sec">Comprobaciones</h2>
      {checks ? (
        <ul className="checks">
          {checks.map((c, i) => (
            <li key={i} className={c.ok ? 'ok' : 'ko'}>
              <span aria-hidden="true">{c.ok ? '✓' : '✕'}</span>
              <span><span className="sr">{c.ok ? 'Correcto: ' : 'Incidencia: '}</span>{c.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">
          {demo ? 'En la demo no se comprueba nada: los datos de 2023 por provincia que da la API están incompletos.' : started ? 'Calculando…' : 'Se activan en cuanto empiece el escrutinio.'}
        </p>
      )}
      <p className="fine">
        Estas comprobaciones solo miran que los datos recibidos sean coherentes. No convierten el escrutinio provisional en oficial:
        los resultados válidos los proclaman las juntas electorales tras el escrutinio general.
      </p>

      <h2 className="sec">De dónde salen los datos</h2>
      <p>
        De la misma API que usa la web oficial del Ministerio del Interior, <a href={ORIGIN} target="_blank" rel="noopener noreferrer">resultados.29neleccionesgenerales.es</a>.
        Se consulta cada 30 segundos mientras tienes la app abierta y se pausa cuando la cierras o bloqueas el móvil.
      </p>

      <h2 className="sec">Instalarla en el móvil</h2>
      <p><b>iPhone:</b> en Safari, botón Compartir y luego «Añadir a pantalla de inicio».</p>
      <p><b>Android:</b> en Chrome, menú ⋮ y luego «Añadir a pantalla de inicio» o «Instalar aplicación».</p>

      <h2 className="sec">Modo demo</h2>
      <p>
        {demo
          ? <>Estás viendo el provisional de julio de 2023. <a href="./">Volver al directo</a></>
          : <>Para ver cómo queda con datos, abre la <a href="?demo=2023">demo con el provisional de 2023</a>.</>}
      </p>
    </section>
  );
}
