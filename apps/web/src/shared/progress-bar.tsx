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
        className="block h-full rounded-full bg-action transition-[width] duration-1000"
        style={{ width: part + '%' }}
      />
    )}
  </div>
)
