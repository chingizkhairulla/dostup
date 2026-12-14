import type { SVGProps } from "react";

/**
 * Support: a round smiley face wearing a headset — the band over the head, ear cushions on both
 * sides, the microphone boom from the right ear down past the chin. Fills the 24×24 grid
 * (3.5–21), like the bell and the gear beside it in the header, so it reads the same size.
 */
const SupportIcon = ({ strokeWidth = 1.75, ...props }: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    {...props}
  >
    {/* Round face with eyes and a smile */}
    <circle cx="12" cy="13" r="6.5" />
    <path d="M9.6 11.8h.01M14.4 11.8h.01" />
    <path d="M9.6 15.2q2.4 2 4.8 0" />
    {/* Headband over the top of the head */}
    <path d="M4 12.5V11a8 8 0 0 1 16 0v1.5" />
    {/* Ear cushions */}
    <rect x="2.5" y="11" width="3" height="5" rx="1.5" />
    <rect x="18.5" y="11" width="3" height="5" rx="1.5" />
    {/* Microphone boom and mouthpiece */}
    <path d="M20 16v1.5a3 3 0 0 1-3 3h-1.5" />
  </svg>
);

export default SupportIcon;
