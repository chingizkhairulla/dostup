import type { SVGProps } from "react";

/**
 * Support: a round smiley face wearing a headset — the band over the head, ear cushions on both
 * sides, the microphone boom from the right ear down past the chin. Fills the 24×24 grid
 * (2–22), like the bell and the gear beside it in the header, so it reads the same size.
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
    <circle cx="12" cy="13.5" r="5.75" />
    <path d="M10 12.5h.01M14 12.5h.01" />
    <path d="M9.8 15.6q2.2 1.8 4.4 0" />
    {/* Headband over the top of the head */}
    <path d="M4.25 11.5V11a7.75 7.75 0 0 1 15.5 0v.5" />
    {/* Ear cushions */}
    <rect x="2" y="10.5" width="4.5" height="7.5" rx="2" />
    <rect x="17.5" y="10.5" width="4.5" height="7.5" rx="2" />
    {/* Microphone boom and mouthpiece */}
    <path d="M19.75 18v.5a3 3 0 0 1-3 3H15" />
  </svg>
);

export default SupportIcon;
