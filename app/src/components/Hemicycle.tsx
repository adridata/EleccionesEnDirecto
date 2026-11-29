import { useMemo } from 'react';

export interface SeatGroup { color: string; n: number; label: string }

/** Hemiciclo: los escaños se colocan por filas concéntricas y se rellenan de izquierda a derecha. */
export function Hemicycle({ groups, total, majority }: { groups: SeatGroup[]; total: number; majority?: number | null }) {
  const W = 400, cx = 200, cy = 204, R = 196;
  const layout = useMemo(() => {
    if (!total) return { pts: [] as { x: number; y: number }[], dot: 0, r0: 0.4 };
    // Número de filas: el mínimo con el que caben los escaños sin que se amontonen.
    // Con pocas filas el hueco central es pequeño; con muchas, se abre como un hemiciclo real.
    const geom = (n: number) => {
      if (n === 1) return { r0: 1, g: 0.18 };
      if (n <= 4) return { r0: 1 - 0.18 * (n - 1), g: 0.18 };
      return { r0: 0.35, g: 0.65 / (n - 1) };
    };
    let rows = 1;
    if (total > 8) {
      for (rows = 2; rows < 20; rows++) {
        const { r0, g } = geom(rows);
        let cap = 0;
        for (let i = 0; i < rows; i++) cap += Math.floor((Math.PI * (r0 + i * g)) / g) + 1;
        if (cap >= total) break;
      }
    }
    const { r0, g } = geom(rows);
    const radii = Array.from({ length: rows }, (_, i) => (rows === 1 ? 1 : r0 + i * g));
    const sumR = radii.reduce((a, b) => a + b, 0);
    const counts = radii.map(r => Math.max(1, Math.round((total * r) / sumR)));
    let diff = total - counts.reduce((a, b) => a + b, 0);
    for (let i = rows - 1; diff !== 0; i = (i - 1 + rows) % rows) {
      counts[i] += diff > 0 ? 1 : -1;
      diff += diff > 0 ? -1 : 1;
    }
    const pts: { x: number; y: number; ang: number; r: number }[] = [];
    // Con muy pocos escaños (una sola fila) el arco se cierra según cuántos haya, para que no queden en las puntas.
    const small = rows === 1;
    // Con varias filas, el arco se abre solo lo necesario para que los escaños queden juntos (pocos escaños no llenan un semicírculo).
    const spanRad = small
      ? Math.PI * Math.min(0.72, 0.09 + 0.09 * total)
      : Math.min(Math.PI, (counts[rows - 1] - 1) * g * 1.15);
    const a0 = Math.PI / 2 + spanRad / 2, a1 = Math.PI / 2 - spanRad / 2;
    const rr = small ? 0.72 : 1;
    radii.forEach((r, i) => {
      const n = counts[i];
      for (let k = 0; k < n; k++) {
        const ang = n === 1 ? Math.PI / 2 : a0 - (k / (n - 1)) * (a0 - a1);
        pts.push({ x: cx + Math.cos(ang) * r * rr * R, y: cy - Math.sin(ang) * r * rr * R, ang, r });
      }
    });
    pts.sort((a, b) => b.ang - a.ang || a.r - b.r);
    const rowGap = small ? 60 : g * R;
    const arc = ((a0 - a1) * rr * R) / Math.max(1, Math.max(...counts) - 1);
    const dot = Math.max(2, Math.min(rowGap, arc, 48) * 0.44);
    return { pts, dot, r0: small ? 0.72 : r0 };
  }, [total]);

  const colors: string[] = [];
  for (const g of groups) for (let i = 0; i < g.n; i++) colors.push(g.color);
  const filled = colors.length;
  const label = groups.filter(g => g.n > 0).map(g => `${g.label} ${g.n}`).join(', ');

  // El marco se ajusta a los puntos (con su radio) para que ninguno quede cortado,
  // y nunca es más estrecho que el ancho de referencia, para que pocos escaños no se vean gigantes.
  const viewBox = useMemo(() => {
    if (!layout.pts.length) return `0 0 ${W} 212`;
    const pad = layout.dot + 2;
    const xs = layout.pts.map(p => p.x), ys = layout.pts.map(p => p.y);
    const minX = Math.min(0, Math.min(...xs) - pad), maxX = Math.max(W, Math.max(...xs) + pad);
    let minY = Math.min(...ys) - pad;
    if (majority) minY = Math.min(minY, cy - R - 8);
    const maxY = Math.max(...ys) + pad;
    return `${minX.toFixed(1)} ${minY.toFixed(1)} ${(maxX - minX).toFixed(1)} ${(maxY - minY).toFixed(1)}`;
  }, [layout, majority]);

  return (
    <svg className="hemi" viewBox={viewBox} role="img" aria-label={`${filled} de ${total} asignados. ${label}`}>
      {layout.pts.map((p, i) => (
        <circle key={i} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r={layout.dot.toFixed(2)} fill={colors[i] ?? 'var(--empty)'} />
      ))}
      {majority ? (
        <line x1={cx} x2={cx} y1={cy - R - 6} y2={cy - R * layout.r0 + 10} className="hemi-majority" />
      ) : null}
    </svg>
  );
}
