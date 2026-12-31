import type { Incident, Severity } from '../domain/types';
import { SITES } from '../domain/catalog';
type Point = [number, number, number?];
type Site = { code: string; x: number; y: number; w: number; d: number; h: number };
const P = (x: number, y: number, z = 0) => [390 + (x - y) * 0.91, 48 + (x + y) * 0.44 - z] as const;
function points(ps: Point[]) {
  return ps
    .map(([x, y, z]) =>
      P(x, y, z)
        .map((v) => v.toFixed(2))
        .join(','),
    )
    .join(' ');
}
function Face({
  ps,
  fill,
  stroke,
  opacity,
  sw = 0.7,
}: {
  ps: Point[];
  fill: string;
  stroke?: string;
  opacity?: number | string;
  sw?: number;
}) {
  return (
    <polygon
      points={points(ps)}
      fill={fill}
      stroke={stroke}
      strokeWidth={sw}
      opacity={opacity}
      strokeLinejoin="round"
    />
  );
}
function Box({
  x,
  y,
  z,
  w,
  d,
  h,
  top,
  front,
  side,
  stroke,
}: {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  top: string;
  front: string;
  side: string;
  stroke?: string;
}) {
  return (
    <g>
      <Face
        ps={[
          [x, y + d, z],
          [x + w, y + d, z],
          [x + w, y + d, z + h],
          [x, y + d, z + h],
        ]}
        fill={front}
        stroke={stroke}
      />
      <Face
        ps={[
          [x + w, y, z],
          [x + w, y + d, z],
          [x + w, y + d, z + h],
          [x + w, y, z + h],
        ]}
        fill={side}
        stroke={stroke}
      />
      <Face
        ps={[
          [x, y, z + h],
          [x + w, y, z + h],
          [x + w, y + d, z + h],
          [x, y + d, z + h],
        ]}
        fill={top}
        stroke={stroke}
      />
    </g>
  );
}
const REGIONS = [
  { code: 'VA', name: 'Virginia', x: 210, y: 10, w: 265, d: 112 },
  { code: 'TN', name: 'Tennessee', x: 10, y: 132, w: 182, d: 174 },
  { code: 'NC', name: 'North Carolina', x: 210, y: 141, w: 282, d: 191 },
  { code: 'SC', name: 'South Carolina', x: 221, y: 352, w: 247, d: 122 },
];
const S: Site[] = [
  { code: 'ROA', x: 330, y: 60, w: 58, d: 38, h: 32 },
  { code: 'KNX', x: 118, y: 161, w: 42, d: 32, h: 28 },
  { code: 'CHA', x: 56, y: 248, w: 48, d: 30, h: 24 },
  { code: 'AVL', x: 244, y: 169, w: 49, d: 35, h: 40 },
  { code: 'BOO', x: 340, y: 161, w: 36, d: 29, h: 23 },
  { code: 'DUR', x: 441, y: 180, w: 45, d: 31, h: 28 },
  { code: 'CLT', x: 305, y: 286, w: 52, d: 36, h: 32 },
  { code: 'RCM', x: 455, y: 291, w: 37, d: 32, h: 19 },
  { code: 'GVL', x: 276, y: 391, w: 43, d: 31, h: 24 },
  { code: 'SPA', x: 391, y: 390, w: 42, d: 33, h: 24 },
];
export const SEV_COLOR: Record<Severity, string> = { 1: '#fa794d', 2: '#edb169', 3: '#edb169', 4: '#edb169' };
const SILENT = '#8198aa',
  NOTICE = '#b3a5df';
export function SiteTheatre({
  active,
  noticeSites,
  selectedSite,
  focusSites,
  onSelect,
  zoom = 1,
}: {
  active: Incident[];
  noticeSites: Set<string>;
  selectedSite: string;
  focusSites: string[];
  onSelect: (site: string) => void;
  zoom?: number;
}) {
  const regionLabels = [
    { code: 'TN', name: 'TENNESSEE', x: 165, y: 130 },
    { code: 'VA', name: 'VIRGINIA', x: 620, y: 125 },
    { code: 'NC', name: 'NORTH CAROLINA', x: 710, y: 330 },
    { code: 'SC', name: 'SOUTH CAROLINA', x: 107, y: 394 },
  ];
  return (
    <svg
      viewBox="95 90 750 400"
      className="rl-theatre-svg"
      style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}
      aria-label="Interactive schematic of Cedarline Health's clinic sites. Select a site for incident details."
    >
      <defs>
        <pattern id="rl-dots" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".65" fill="#52627b" opacity=".35" />
        </pattern>
        <linearGradient id="rl-floor" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#27354a" />
          <stop offset="1" stopColor="#142132" />
        </linearGradient>
        <radialGradient id="rl-wash">
          <stop offset="0" stopColor="#24374c" stopOpacity=".6" />
          <stop offset="1" stopColor="#101a28" stopOpacity="0" />
        </radialGradient>
        <filter id="rl-shadow" x="-.5" y="-.5" width="2" height="2">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>
      <rect x="0" y="0" width="880" height="512" fill="url(#rl-dots)" />
      <ellipse cx="445" cy="280" rx="405" ry="235" fill="url(#rl-wash)" />
      {REGIONS.map((r) => (
        <g key={r.code}>
          <Face
            ps={[
              [r.x - 6, r.y - 2, -9],
              [r.x + r.w + 8, r.y - 2, -9],
              [r.x + r.w + 8, r.y + r.d + 8, -9],
              [r.x - 6, r.y + r.d + 8, -9],
            ]}
            fill="#070d15"
            opacity=".5"
          />
          <Box
            x={r.x}
            y={r.y}
            z={-1}
            w={r.w}
            d={r.d}
            h={10}
            top="url(#rl-floor)"
            front="#101d2b"
            side="#0b1520"
            stroke="#465771"
          />
          <Face
            ps={[
              [r.x + 5, r.y + 5, 9.2],
              [r.x + r.w - 5, r.y + 5, 9.2],
              [r.x + r.w - 5, r.y + r.d - 5, 9.2],
              [r.x + 5, r.y + r.d - 5, 9.2],
            ]}
            fill="none"
            stroke="#51677b"
            opacity=".65"
          />
          {/* Fine site-layout grid and apron markings; not network topology. */}
          {Array.from({ length: Math.floor(r.w / 38) }, (_, i) => {
            const x = r.x + 16 + i * 38;
            return (
              <polyline
                key={'x' + i}
                points={points([
                  [x, r.y + 11, 9.4],
                  [x, r.y + r.d - 11, 9.4],
                ])}
                stroke="#4b6177"
                opacity=".2"
                strokeWidth=".6"
              />
            );
          })}
          {Array.from({ length: Math.floor(r.d / 38) }, (_, i) => {
            const y = r.y + 16 + i * 38;
            return (
              <polyline
                key={'y' + i}
                points={points([
                  [r.x + 11, y, 9.4],
                  [r.x + r.w - 11, y, 9.4],
                ])}
                stroke="#4b6177"
                opacity=".2"
                strokeWidth=".6"
              />
            );
          })}
          <Face
            ps={[
              [r.x + 12, r.y + r.d - 20, 9.6],
              [r.x + r.w - 12, r.y + r.d - 20, 9.6],
              [r.x + r.w - 12, r.y + r.d - 13, 9.6],
              [r.x + 12, r.y + r.d - 13, 9.6],
            ]}
            fill="#0e1b2b"
            opacity=".8"
          />
          <polyline
            points={points([
              [r.x + 16, r.y + r.d - 16.5, 9.7],
              [r.x + r.w - 16, r.y + r.d - 16.5, 9.7],
            ])}
            stroke="#697c8d"
            strokeDasharray="3 5"
            opacity=".6"
          />
        </g>
      ))}
      {regionLabels.map((r) => (
        <g key={r.code}>
          <text x={r.x} y={r.y} fontSize="11" fill="#a6bbcb" className="rl-map-state">
            {r.name}
          </text>
          <line x1={r.x} y1={r.y + 5} x2={r.x + 24} y2={r.y + 5} stroke="#69849a" opacity=".8" />
        </g>
      ))}
      {[...S]
        .sort((a, b) => a.x + a.y - (b.x + b.y))
        .map((s) => {
          const incidents = active.filter((i) => i.sites.includes(s.code)),
            sev = incidents.map((i) => i.severity).sort()[0],
            notice = noticeSites.has(s.code);
          const selected = s.code === selectedSite,
            focused = focusSites.includes(s.code);
          const c = sev ? SEV_COLOR[sev] : notice ? NOTICE : SILENT;
          const x = s.x - s.w / 2,
            y = s.y - s.d / 2,
            z = 10;
          // Label is anchored just in front of the building. All site geometry is illustrative.
          const [baseX, baseY] = P(s.x, s.y + s.d / 2 + 7, 10),
            lx = baseX + (s.code === 'AVL' ? -84 : 0),
            ly = baseY + (s.code === 'AVL' ? -2 : 0),
            [mx, my] = P(s.x, s.y, 10 + s.h);
          const label = s.code === 'RCM' ? 'Remote cycle' : SITES[s.code]!.name.replace(' (HQ)', '');
          const labelW = Math.max(60, label.length * 6.4 + 21);
          return (
            <g
              key={s.code}
              className={`rl-site${selected ? ' selected' : ''}${sev ? ' active' : ''}${focused ? ' focused' : ''}`}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              aria-label={`${SITES[s.code]!.name}, ${incidents.length ? incidents.length + ' active incident' + (incidents.length === 1 ? '' : 's') + ' · SEV' + sev : notice ? 'notice outstanding' : 'no active incidents'}`}
              onClick={() => onSelect(s.code)}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  onSelect(s.code);
                }
              }}
              style={{ '--site': c } as React.CSSProperties}
            >
              <Face
                ps={[
                  [x - 11, y - 10, 9.8],
                  [x + s.w + 11, y - 10, 9.8],
                  [x + s.w + 11, y + s.d + 12, 9.8],
                  [x - 11, y + s.d + 12, 9.8],
                ]}
                fill={selected ? '#464252' : sev ? '#353b49' : '#263747'}
                stroke={selected || focused ? c : '#53667b'}
                sw={selected ? 1.55 : 0.7}
              />
              {(sev || notice) && (
                <Face
                  ps={[
                    [x - 16, y - 15, 9.9],
                    [x + s.w + 16, y - 15, 9.9],
                    [x + s.w + 16, y + s.d + 17, 9.9],
                    [x - 16, y + s.d + 17, 9.9],
                  ]}
                  fill="none"
                  stroke={c}
                  sw={selected ? 1.7 : 0.8}
                  opacity={0.65}
                />
              )}
              <Face
                ps={[
                  [x + 8, y + 5, 10],
                  [x + s.w + 18, y + 5, 10],
                  [x + s.w + 18, y + s.d + 13, 10],
                  [x + 8, y + s.d + 13, 10],
                ]}
                fill="#080f19"
                opacity=".44"
              />
              <Box
                x={x}
                y={y}
                z={z}
                w={s.w}
                d={s.d}
                h={s.h}
                top={sev ? '#b5c1c8' : '#97a9b8'}
                front="#52687d"
                side="#354b61"
                stroke="#25394d"
              />
              {/* Recessed windows and facade strip give the site models material and scale. */}
              {Array.from({ length: Math.max(2, Math.floor(s.w / 12)) }, (_, i) => {
                const xx = x + 5 + i * 11;
                return (
                  <g key={i}>
                    <Face
                      ps={[
                        [xx, y + s.d + 0.1, z + 8],
                        [xx + 6, y + s.d + 0.1, z + 8],
                        [xx + 6, y + s.d + 0.1, z + 16],
                        [xx, y + s.d + 0.1, z + 16],
                      ]}
                      fill={sev ? '#f5a175' : '#adc6cf'}
                      opacity={sev ? 0.9 : 0.62}
                    />
                    {s.h > 29 && (
                      <Face
                        ps={[
                          [xx, y + s.d + 0.2, z + 22],
                          [xx + 6, y + s.d + 0.2, z + 22],
                          [xx + 6, y + s.d + 0.2, z + 28],
                          [xx, y + s.d + 0.2, z + 28],
                        ]}
                        fill="#c2d0d5"
                        opacity=".7"
                      />
                    )}
                  </g>
                );
              })}
              {Array.from({ length: Math.max(2, Math.floor(s.d / 11)) }, (_, i) => {
                const yy = y + 5 + i * 10;
                return (
                  <Face
                    key={i}
                    ps={[
                      [x + s.w + 0.2, yy, z + 8],
                      [x + s.w + 0.2, yy + 5, z + 8],
                      [x + s.w + 0.2, yy + 5, z + 16],
                      [x + s.w + 0.2, yy, z + 16],
                    ]}
                    fill="#7da0b0"
                    opacity=".58"
                  />
                );
              })}
              <Face
                ps={[
                  [x, y + s.d + 0.3, z + s.h - 5],
                  [x + s.w, y + s.d + 0.3, z + s.h - 5],
                  [x + s.w, y + s.d + 0.3, z + s.h - 2],
                  [x, y + s.d + 0.3, z + s.h - 2],
                ]}
                fill={c}
                opacity={sev ? 0.95 : 0.65}
              />
              <Box
                x={x + 4}
                y={y + 4}
                z={z + s.h}
                w={s.w - 8}
                d={s.d - 8}
                h={2}
                top="#b3c0c8"
                front="#6f8496"
                side="#5b7084"
              />
              <Box
                x={x + s.w - 18}
                y={y + 7}
                z={z + s.h + 2}
                w={11}
                d={9}
                h={4}
                top="#d2d9dc"
                front="#7f93a2"
                side="#5f7282"
                stroke="#637b8f"
              />
              {s.code !== 'RCM' && (
                <g>
                  <Face
                    ps={[
                      [x + 9, y + 11, z + s.h + 2.3],
                      [x + 21, y + 11, z + s.h + 2.3],
                      [x + 21, y + 15, z + s.h + 2.3],
                      [x + 9, y + 15, z + s.h + 2.3],
                    ]}
                    fill="#405b70"
                  />
                  <Face
                    ps={[
                      [x + 13, y + 7, z + s.h + 2.3],
                      [x + 17, y + 7, z + s.h + 2.3],
                      [x + 17, y + 19, z + s.h + 2.3],
                      [x + 13, y + 19, z + s.h + 2.3],
                    ]}
                    fill="#405b70"
                  />
                </g>
              )}
              {s.code === 'AVL' && (
                <Box
                  x={x + 2}
                  y={y + s.d - 5}
                  z={z}
                  w={22}
                  d={14}
                  h={12}
                  top="#8699ab"
                  front="#607489"
                  side="#3e5166"
                  stroke="#34495d"
                />
              )}
              {(sev || notice) && (
                <g pointerEvents="none">
                  <line x1={mx} y1={my - 3} x2={mx} y2={my - 24} stroke={c} strokeWidth="1.2" />
                  <circle
                    cx={mx}
                    cy={my - 28}
                    r="11"
                    stroke={c}
                    fill="none"
                    opacity=".62"
                    className="rl-site-ring"
                  />
                  <circle cx={mx} cy={my - 28} r="7" fill="#1b2a3b" stroke={c} strokeWidth="1.2" />
                  <circle cx={mx} cy={my - 28} r="3.7" fill={c} />
                  {sev && (
                    <text x={mx + 13} y={my - 24} fill={c} fontSize="10" fontWeight="700">
                      SEV{sev}
                    </text>
                  )}
                </g>
              )}
              <g className="rl-site-name">
                {s.code === 'AVL' && (
                  <path
                    d={`M${baseX} ${baseY} L${lx + labelW / 2} ${ly + 12}`}
                    fill="none"
                    stroke="#9eb2c2"
                    strokeWidth="1"
                  />
                )}
                <rect
                  x={lx - labelW / 2}
                  y={ly + 1}
                  width={labelW}
                  height="22"
                  rx="3"
                  fill={selected ? '#f2e9dc' : '#142234'}
                  stroke={selected ? c : '#42596c'}
                  strokeWidth={selected ? 1.2 : 0.7}
                />
                <circle cx={lx - labelW / 2 + 9} cy={ly + 12} r="3.1" fill={c} />
                <text
                  x={lx - labelW / 2 + 16}
                  y={ly + 15.6}
                  fontSize="11.6"
                  fill={selected ? '#222d3c' : '#becdd9'}
                  fontWeight={selected ? '650' : '500'}
                >
                  {label}
                </text>
              </g>
            </g>
          );
        })}
    </svg>
  );
}
