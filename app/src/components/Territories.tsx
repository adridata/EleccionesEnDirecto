import { useMemo, useState } from 'react';
import { fmtPct, type Catalog, type Scope } from '../lib/model';
import type { ChamberId } from '../lib/types';
import { ghostOf, rich } from './Summary';

export function Territories({ circs, chamber, cat, onOpen }: { circs: Scope[]; chamber: ChamberId; cat: Catalog | null; onOpen: (s: Scope) => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const norm = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const nq = norm(q.trim());
    return circs.filter(c => !nq || norm(c.name).includes(nq)).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [circs, q]);

  return (
    <section>
      <label className="search">
        <span className="sr">Buscar {chamber === 'congreso' ? 'provincia' : 'circunscripción'}</span>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={chamber === 'congreso' ? 'Buscar provincia' : 'Buscar provincia o isla'} autoComplete="off" />
      </label>
      <ul className="terr">
        {list.map(s => {
          const real = rich(s, chamber, cat).filter(p => p.cargos > 0);
          const ghost = real.length ? null : ghostOf(s, chamber, cat);
          const ps = real.length ? real : (ghost ?? []).filter(p => p.cargos > 0);
          const chips: { c: string; k: string }[] = [];
          ps.forEach(p => { for (let i = 0; i < p.cargos; i++) chips.push({ c: p.info.color, k: `${p.code}-${i}` }); });
          while (chips.length < s.seats) chips.push({ c: '', k: `e-${chips.length}` });
          return (
            <li key={s.key + s.nivel}>
              <button className={`terr-row${(s as { partial?: boolean }).partial ? ' partial' : ''}`} onClick={() => onOpen(s)}>
                <span className="terr-name">{s.name}</span>
                <span className="terr-pct">{(s as { blocked?: boolean }).blocked ? 'sin datos' : (s as { partial?: boolean }).partial ? 'cargando 2023' : s.started ? fmtPct(s.mesasPct, 1) : ghost ? 'así en 2023' : '–'}</span>
                <span className={`chips${ghost ? ' ghost' : ''}`} aria-label={ps.map(p => `${p.info.siglas} ${p.cargos}`).join(', ') || 'Sin escaños asignados'}>
                  {chips.map(ch => <i key={ch.k} style={ch.c ? { background: ch.c } : undefined} />)}
                </span>
              </button>
            </li>
          );
        })}
        {!list.length ? <li className="empty">Ningún resultado para «{q}».</li> : null}
      </ul>
    </section>
  );
}
