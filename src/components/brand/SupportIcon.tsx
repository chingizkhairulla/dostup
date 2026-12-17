import type { SVGProps } from "react";

/**
 * Support: a round smiley face wearing a headset — the band over the head, ear cushions on both
 * sides, the microphone boom from the right ear down past the chin, with a round mouthpiece. Spans y 2–22 like the bell and
 * the gear beside it in the header, so their top and bottom edges line up.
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
    <circle cx="12" cy="13.25" r="6.5" />
    <path d="M9.6 12h.01M14.4 12h.01" />
    <path d="M9.4 15.2q2.6 2.1 5.2 0" />
    {/* Headband: its top touches y=2, the same top line as the bell and the gear */}
    <path d="M3.625 10.5v-.125a8.375 8.375 0 0 1 16.75 0v.125" />
    {/* Ear cushions, just outside the face */}
    <rect x="1.75" y="10.5" width="3.75" height="6.25" rx="1.75" />
    <rect x="18.5" y="10.5" width="3.75" height="6.25" rx="1.75" />
    {/* Microphone boom ending in a round mouthpiece; its bottom sits on y=22, the bell's bottom line */}
    <path d="M20.375 16.75v1a3 3 0 0 1-3 3h-1.5" />
    <circle cx="14.375" cy="20.75" r="1.25" fill="currentColor" />
  </svg>
);

export default SupportIcon;
