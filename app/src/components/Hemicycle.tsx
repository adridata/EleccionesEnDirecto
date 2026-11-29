import { useMemo } from 'react';

export interface SeatGroup { color: string; n: number; label: string }

/** Hemiciclo: los escaños se colocan por filas concéntricas y se rellenan de izquierda a derecha. */
export function Hemicycle({ groups, total, majority }: { groups: SeatGroup[]; total: number; majority?: number | null }) {
  const W = 400, cx = 200, cy = 204, R = 196;
  const layout = useMemo(() => {
    if (!total) return { pts: [] as { x: number; y: number }[], dot: 0, r0: 0.4 };
    const rows = total <= 8 ? 1 : total <= 40 ? 3 : Math.max(4, Math.round(Math.sqrt(total / 3.6)));
    const r0 = rows === 1 ? 1 : 0.4;
    const radii = Array.from({ length: rows }, (_, i) => (rows === 1 ? 1 : r0 + (i * (1 - r0)) / (rows - 1)));
    const sumR = radii.reduce((a, b) => a + b, 0);
    const counts = radii.map(r => Math.max(1, Math.round((total * r) / sumR)));
    let diff = total - counts.reduce((a, b) => a + b, 0);
    for (let i = rows - 1; diff !== 0; i = (i - 1 + rows) % rows) {
      counts[i] += diff > 0 ? 1 : -1;
      diff += diff > 0 ? -1 : 1;
    }
    const pts: { x: number; y: number; ang: number; r: number }[] = [];
    // Con muy pocos escaños se usa un arco más cerrado para que los asientos no queden en el suelo.
    const small = rows === 1;
    const a0 = small ? Math.PI * 0.86 : Math.PI, a1 = small ? Math.PI * 0.14 : 0;
    const rr = small ? 0.72 : 1;
    radii.forEach((r, i) => {
      const n = counts[i];
      for (let k = 0; k < n; k++) {
        const ang = n === 1 ? Math.PI / 2 : a0 - (k / (n - 1)) * (a0 - a1);
        pts.push({ x: cx + Math.cos(ang) * r * rr * R, y: cy - Math.sin(ang) * r * rr * R, ang, r });
      }
    });
    pts.sort((a, b) => b.ang - a.ang || a.r - b.r);
    const rowGap = small ? 60 : ((1 - r0) * R) / (rows - 1);
    const arc = ((a0 - a1) * rr * R) / Math.max(1, Math.max(...counts) - 1);
    const dot = Math.max(2, Math.min(rowGap, arc, 52) * 0.43);
    return { pts, dot, r0: small ? 0.72 : r0 };
  }, [total]);

  const colors: string[] = [];
  for (const g of groups) for (let i = 0; i < g.n; i++) colors.push(g.color);
  const filled = colors.length;
  const label = groups.filter(g => g.n > 0).map(g => `${g.label} ${g.n}`).join(', ');

  return (
    <svg className="hemi" viewBox={`0 0 ${W} 212`} role="img" aria-label={`${filled} de ${total} asignados. ${label}`}>
      {layout.pts.map((p, i) => (
        <circle key={i} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r={layout.dot.toFixed(2)} fill={colors[i] ?? 'var(--empty)'} />
      ))}
      {majority ? (
        <line x1={cx} x2={cx} y1={cy - R - 6} y2={cy - R * layout.r0 + 10} className="hemi-majority" />
      ) : null}
    </svg>
  );
}
