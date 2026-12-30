// Looks that several parts of the statistics share.
export const grid = 'w-full border-collapse tabular-nums'
export const cell = 'border-b border-line px-2.5 py-2 text-right font-[480] '
// For the first column, which has names instead of numbers.
export const first = 'left-0 first:pl-0 first:text-left '
export const line = 'last:*:border-b-0'
export const term = 'text-xs text-muted '
export const value = 'font-[560] tabular-nums'
export const tiles = 'flex flex-wrap gap-3 max-md:gap-2.5'
// Lists next to each other. Four of them fit on a computer.
export const side =
  'grid grid-cols-[repeat(auto-fit,minmax(min(12rem,100%),1fr))] gap-x-7 gap-y-5'
// While another period is on its way.
export const fading =
  '*:not-[.channel-head]:opacity-55 *:not-[.channel-head]:transition-opacity *:not-[.channel-head]:duration-150'
// What an account's row has beside its name, or below it where there's no room.
// There it lines up with the name, except on phones, which need the width.
export const below = 'max-lg:[grid-area:2/1/auto/-1] max-lg:pl-12 max-md:pl-0 '
// An account in the list of all of them.
export const accountRow =
  'grid min-h-16.5 grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_120px_16px] items-center gap-x-5 gap-y-2.5 px-4 py-2.5 max-lg:grid-cols-[minmax(0,1fr)_16px] '
