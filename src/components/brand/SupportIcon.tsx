import type { SVGProps } from "react";

/**
 * Support: a plain headset — one band over the top with the ear cushions on its outside, the
 * microphone boom running from the right ear down to the mouthpiece. Fills the 24×24 grid
 * (3–22 high), like the bell and the gear beside it in the header, so it reads the same size.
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
    {/* Headband over the top, down to the ears */}
    <path d="M4 17V11a8 8 0 0 1 16 0v6" />
    {/* Ear cushions, on the outside of the band */}
    <path d="M4 11.5H3a1.5 1.5 0 0 0-1.5 1.5v2.5A1.5 1.5 0 0 0 3 17h1" />
    <path d="M20 11.5h1a1.5 1.5 0 0 1 1.5 1.5v2.5a1.5 1.5 0 0 1-1.5 1.5h-1" />
    {/* Microphone boom and mouthpiece */}
    <path d="M20 17v.5a3.5 3.5 0 0 1-3.5 3.5H14.3" />
    <rect x="9.7" y="19.9" width="4.6" height="2.2" rx="1.1" />
  </svg>
);

export default SupportIcon;
