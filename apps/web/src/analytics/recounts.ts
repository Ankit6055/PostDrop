import type { Span } from '../../../api/src/insights/statistics'
import type { Account } from '../accounts/accounts'

// Days since which a platform counts something in another way, which can look
// like a rise or a fall. YouTube didn't say on which day of a week in August.
type Recount = { since: string; until?: string; text: (day: string) => string }
const recounts: Record<Account['provider'], Recount[]> = {
  instagram: [
    {
      since: '2026-12-14',
      text: (day) =>
        `Instagram counts interactions in another way since ${day}, so they can differ from what it showed before that. A rise or fall around that day can come from it too.`,
    },
  ],
  youtube: [
    {
      since: '2026-08-24',
      until: '2026-08-27',
      text: () =>
        'Since late August 2026, a view of a longer video or a live stream counts as soon as it starts, as for Shorts, so views from before that are lower.',
    },
    {
      since: '2026-11-16',
      text: (day) =>
        `Since ${day}, YouTube also counts people who watch together on a TV, so views and watch time from before that are lower.`,
    },
  ],
  linkedin: [],
}
// Those that happened within some days.
export const recounted = (
  provider: Account['provider'],
  { from, to }: Span,
  name: (day: string) => string,
) =>
  recounts[provider]
    .filter(({ since, until = since }) => from < until && to >= since)
    .map(({ since, text }) => text(name(since)))
