// A few simple line icons, drawn on a 24px grid. They take the text colour.

const paths = {
  speaker: 'M4 9h4l5-4v14l-5-4H4z M16.5 8.5a5 5 0 0 1 0 7 M19 6a8.5 8.5 0 0 1 0 12',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12 M18 6L6 18',
  back: 'M15 6l-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  plus: 'M12 5v14 M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v9H5z',
  expand: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
  shrink: 'M9 4v5H4 M15 4v5h5 M9 20v-5H4 M15 20v-5h5',
  backspace: 'M9 5h11v14H9l-6-7z M12 9l5 6 M17 9l-5 6',
  move: 'M12 3v18 M3 12h18 M12 3l-3 3 M12 3l3 3 M12 21l-3-3 M12 21l3-3 M3 12l3-3 M3 12l3 3 M21 12l-3-3 M21 12l-3 3',
  shuffle: 'M4 7h3c5 0 5 10 10 10h3 M4 17h3c2 0 3-1.5 4-3.5 M13 9.5c1-2 2-2.5 4-2.5h3 M18 4l3 3-3 3 M18 14l3 3-3 3',
  upload: 'M12 16V4 M7 9l5-5 5 5 M4 20h16',
  download: 'M12 4v12 M7 11l5 5 5-5 M4 20h16',
  pause: 'M9 6v12 M15 6v12',
  play: 'M8 5l11 7-11 7z',
  leave: 'M14 4h5v16h-5 M10 8l-4 4 4 4 M6 12h10',
  enter: 'M10 4H5v16h5 M14 8l4 4-4 4 M18 12H8',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[name]} />
    </svg>
  );
}

/** OpenCourt mark: a court seen from above, with the net. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect x="2" y="7" width="28" height="18" rx="2" fill="#2563a8" />
      <rect x="4" y="9" width="24" height="14" fill="none" stroke="#fff" strokeWidth="1.5" />
      <path d="M4 16h8 M20 16h8 M12 9v14 M20 9v14" stroke="#fff" strokeWidth="1.2" />
      <path d="M16 5v22" stroke="#e8382d" strokeWidth="2.5" />
    </svg>
  );
}
