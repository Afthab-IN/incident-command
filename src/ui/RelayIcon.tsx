import type { SVGProps } from 'react';
export function RelayIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: string }) {
  const path: Record<string, string> = {
    arrow: 'M5 12h14m-6-6 6 6-6 6',
    external: 'M7 17 17 7M8 7h9v9',
    chevron: 'm9 6 6 6-6 6',
    back: 'm15 6-6 6 6 6',
    play: 'm9 5 11 7-11 7z',
    pause: 'M9 5v14m7-14v14',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 4v5l4 2',
    plus: 'M12 5v14M5 12h14',
    check: 'm5 12 4 4L19 6',
    map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15',
    radio: 'M12 12h.1M9 9a4 4 0 1 0 6 6M15 9a4 4 0 0 0-6 6M6 6a8 8 0 0 0 0 12m12-12a8 8 0 0 1 0 12',
    list: 'M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1',
    warning: 'M12 3l9 17H3L12 3Zm0 6v5m0 3v.1',
    filter: 'M4 6h16m-13 6h10m-7 6h4',
    folder: 'M3 5h7l2 2h9v12H3z',
    person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21v-3a8 8 0 0 1 16 0v3',
    refresh: 'M20 7a9 9 0 1 0 1 9m-1-12v5h-5',
    close: 'M6 6l12 12m0-12L6 18',
    pin: 'M12 21c4-6 7-9 7-13a7 7 0 0 0-14 0c0 4 3 7 7 13zm0-15a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
    activity: 'M2 12h6l3-7 3 14 3-7h5',
    shield: 'M12 3l8 3v6c0 6-8 9-8 9s-8-3-8-9V6l8-3zm-4 9 3 3 5-6',
  };
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path d={path[name] ?? path.activity} />
    </svg>
  );
}
