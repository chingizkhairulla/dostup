import type { SVGProps } from "react";

// The headset is drawn 15.8 high, so it is scaled up to span y 2–22 like the bell and the gear beside it.
const SCALE = 1.265;

/** Support: a headset — ear cushions, the band over the head and the microphone boom. */
const SupportIcon = ({ strokeWidth = 1.75, ...props }: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    // Divided by the scale, so the line stays as thick as in the neighbouring icons.
    strokeWidth={Number(strokeWidth) / SCALE}
    strokeLinecap="round"
    strokeLinejoin="round"
    overflow="visible"
    aria-hidden
    {...props}
  >
    <g transform={`translate(12 12) scale(${SCALE}) translate(-12 -13.9)`}>
      <path d="M3.2 11.1C2.5 11.4 2 12 2 12.8v1.9c0 .8.6 1.4 1.4 1.4h1v-2.5a7.6 7.6 0 0 1 15.2 0v2.5h1c.8 0 1.4-.6 1.4-1.4v-1.9c0-.8-.5-1.4-1.2-1.7" />
      <path d="M19.6 16.1v.3a4.2 4.2 0 0 1-4.2 4.2h-1" />
      <rect x="9.2" y="19.4" width="5.2" height="2.4" rx="1.2" />
    </g>
  </svg>
);

export default SupportIcon;
