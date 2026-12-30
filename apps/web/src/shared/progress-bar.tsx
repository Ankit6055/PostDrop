// How far something is, in percent, or only that it's going on when that isn't
// known.
export const ProgressBar = ({ label, part }: { label: string; part?: number }) => (
  <div
    className="h-1 w-full overflow-hidden rounded-full bg-line"
    role="progressbar"
    aria-label={label}
    aria-valuenow={part}
  >
    {part === undefined ? (
      <i className="block h-full animate-shimmer bg-linear-to-r from-transparent via-action to-transparent" />
    ) : (
      <i
        className="block h-full w-full origin-left rounded-full bg-action transition-transform duration-1000"
        style={{ transform: `scaleX(${part / 100})` }}
      />
    )}
  </div>
)
