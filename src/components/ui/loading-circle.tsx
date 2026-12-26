/** A big smooth loading circle in the middle of its window or section. */
const LoadingCircle = () => (
  <div role="status" className="flex h-full min-h-40 w-full items-center justify-center">
    {/* The page turns the layer, not the lines inside the picture: turning lines looks jagged. */}
    <div className="h-10 w-10 transform-gpu animate-spin will-change-transform">
      <svg viewBox="0 0 40 40" fill="none" className="h-full w-full" aria-hidden>
        <circle cx="20" cy="20" r="17" strokeWidth="3" className="stroke-primary/20" />
        <path d="M20 3a17 17 0 0 1 17 17" strokeWidth="3" strokeLinecap="round" className="stroke-primary" />
      </svg>
    </div>
  </div>
);

export default LoadingCircle;
