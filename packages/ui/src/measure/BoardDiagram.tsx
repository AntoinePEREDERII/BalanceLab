/**
 * Our own top-view drawing of the board (no Nintendo artwork): the sensor
 * rectangle of PRT-17, the four sensors, the COP dot and its trail.
 * Coordinates follow spec §6.4: origin at the centre, +x to the user's
 * right, +y to the front (the power-button side), drawn at the top.
 */
import { DEFAULT_GEOMETRY, type BoardGeometry } from '@balancelab/protocol';
import { useTranslation } from 'react-i18next';
import type { CopPoint } from './liveView.ts';

const MARGIN_MM = 40;

export interface BoardDiagramProps {
  cop: CopPoint | null;
  trail: readonly CopPoint[];
  geometry?: BoardGeometry;
}

export function BoardDiagram({ cop, trail, geometry = DEFAULT_GEOMETRY }: BoardDiagramProps) {
  const { t } = useTranslation();
  const hx = geometry.lengthMm / 2;
  const hy = geometry.widthMm / 2;
  const w = geometry.lengthMm + 2 * MARGIN_MM;
  const h = geometry.widthMm + 2 * MARGIN_MM;
  // SVG y grows downwards; the board's +y (front) is up.
  const sx = (xMm: number) => xMm;
  const sy = (yMm: number) => -yMm;
  const label =
    cop === null
      ? t('measure.copNone')
      : t('measure.copAt', { x: cop.xMm.toFixed(0), y: cop.yMm.toFixed(0) });

  return (
    <figure className="grid gap-2">
      <svg
        viewBox={`${String(-w / 2)} ${String(-h / 2 - 24)} ${String(w)} ${String(h + 24)}`}
        role="img"
        aria-label={label}
        data-testid="board-diagram"
        className="w-full max-w-xl"
      >
        <text x={0} y={-h / 2 - 8} textAnchor="middle" className="fill-fg-muted text-[16px]">
          {t('measure.front')}
        </text>
        <rect
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          rx={36}
          className="fill-surface-muted stroke-border"
          strokeWidth={3}
        />
        <rect
          x={-hx}
          y={-hy}
          width={2 * hx}
          height={2 * hy}
          className="fill-none stroke-border"
          strokeWidth={2}
          strokeDasharray="8 6"
        />
        <line x1={-12} y1={0} x2={12} y2={0} className="stroke-fg-muted" strokeWidth={2} />
        <line x1={0} y1={-12} x2={0} y2={12} className="stroke-fg-muted" strokeWidth={2} />
        {[
          [hx, hy],
          [hx, -hy],
          [-hx, hy],
          [-hx, -hy],
        ].map(([x = 0, y = 0]) => (
          <circle
            key={`${String(x)},${String(y)}`}
            cx={sx(x)}
            cy={sy(y)}
            r={10}
            className="fill-surface stroke-fg-muted"
            strokeWidth={3}
          />
        ))}
        {trail.length > 1 ? (
          <polyline
            points={trail.map((p) => `${String(sx(p.xMm))},${String(sy(p.yMm))}`).join(' ')}
            className="fill-none stroke-primary opacity-50"
            strokeWidth={4}
            strokeLinejoin="round"
            data-testid="cop-trail"
          />
        ) : null}
        {cop !== null ? (
          <circle
            cx={sx(cop.xMm)}
            cy={sy(cop.yMm)}
            r={12}
            className="fill-primary stroke-surface"
            strokeWidth={3}
            data-testid="cop-dot"
            data-x-mm={cop.xMm.toFixed(1)}
            data-y-mm={cop.yMm.toFixed(1)}
          />
        ) : null}
      </svg>
      <figcaption className="text-sm text-fg-muted">{label}</figcaption>
    </figure>
  );
}
