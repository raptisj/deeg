import type { ReactNode } from "react";

function Sketch({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 116" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      className="mt-4 w-44 max-w-full md:mt-6 md:w-52">
      {children}
    </svg>
  );
}

function Sleeve() {
  return (
    <g fill="var(--color-background)">
      <path d="M0 1 74 0l1 74-74 1Z" />
      <path d="M7 9h33M7 15h18" />
      <g transform="rotate(-14 36 42)">
        <path d="M17 20h8q9 0 9 10l1 20q0 7 6 7t5-10l-2-5 16-2q-4 5-4 12c0 21-29 21-30 3l2-25q0-5-5-5h-6Z" />
        <ellipse cx="52" cy="41" rx="9" ry="3" fill="var(--color-accent)" />
        <path d="M12 24l5-3v4h-5ZM26 34h5m-6 6h6m-7 6h6" />
      </g>
    </g>
  );
}

export function ScanSketch() {
  return (
    <Sketch>
      <g fill="var(--color-background)">
        {/* Fingers behind the sleeve and phone. */}
        <path d="M13 92q9-9 13-27l5-15q2-5 12-10l11 44-16 13-6 10" />
        <path d="M174 108q-6-10-12-13l-19-9 3-46q12 2 17 13l9 23q3 10 12 16" />
        <g transform="translate(38 13) rotate(-8 37 37)"><Sleeve /></g>
        <path d="M29 79q1-9 11-15l11-12c5-5 12 1 7 9l-9 14q2 15-12 22l-5 8" />
        <path d="M47 58q3 4 7 4M39 76l4-4" strokeWidth="1.3" />

        <g transform="translate(108 11) rotate(6 24 41)">
          <rect width="48" height="82" rx="8" />
          <path d="M19 5h10M6 22v-6h6m24 0h6v6M6 46v6h6m24 0h6v-6" />
          <g transform="translate(10 20) scale(.37)" strokeWidth="4"><Sleeve /></g>
          <circle cx="24" cy="68" r="6" fill="var(--color-accent)" />
          <path d="M0 40c-10-1-10 10 0 10h3a5 5 0 0 0 0-10Zm0 10c-10 0-10 10 0 10h2a5 5 0 0 0 0-10Zm0 10c-9 0-9 10 0 10a5 5 0 0 0 0-10Z" />
        </g>
        <path d="M166 78q-2-10-11-15l-11-6c-8-4-12 4-5 10l9 8q-2 16 13 22l7 10" />
        <path d="M145 59q-4 2-4 6m15 12-4-4" strokeWidth="1.3" />
        <path d="m5 96 10-10 23 18-7 9m137 0-7-10 22-17 11 11" />
      </g>
      <path d="m24 17-7-5m16 0-2-9m-9 23-10 1" />
    </Sketch>
  );
}

export function DiscoverSketch() {
  return (
    <Sketch>
      <circle cx="86" cy="58" r="43" />
      <circle cx="86" cy="58" r="15" fill="var(--color-accent)" />
      <circle cx="86" cy="58" r="2" fill="currentColor" />
      <path d="M50 55q4-28 32-33M56 54q4-21 23-25m-17 23q4-13 15-17M85 94q21 0 32-18M87 88q16-1 24-14" strokeWidth="1.6" />
      <path d="M21 57v4m7-12v20m7-15v10m102-10v10m8-22v34m8-23v12m8-17v22m8-14v6"
        stroke="var(--color-accent)" strokeWidth="3" />
      <path d="m134 27-1-14 17-5 1 13" />
      <g fill="currentColor" transform="rotate(-16 142 22)">
        <ellipse cx="130" cy="26" rx="4" ry="2.5" />
        <ellipse cx="148" cy="25" rx="4" ry="2.5" />
      </g>
    </Sketch>
  );
}

export function SaveSketch() {
  return (
    <Sketch>
      <g transform="translate(62 23) rotate(-15 37 37)" fill="var(--color-background)">
        <path d="M0 1 74 0l1 74-74 1Z" />
        <path d="M10 7 85 6v74l-74 1Z" transform="rotate(9 47 43)" />
      </g>
      <g transform="translate(75 29) rotate(4 37 37)">
        <Sleeve />
        <circle cx="60" cy="8" r="13" fill="var(--color-accent)" />
        <path d="M53 8h14M60 1v14" />
      </g>
      <path d="m150 16 6-9m2 17 10-4m-9 13 9 2" />
    </Sketch>
  );
}
