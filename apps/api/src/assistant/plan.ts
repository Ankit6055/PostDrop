import type { UIMessage } from 'ai'
import { z } from 'zod'
import { byteLength, crowded, fitsTags } from '../publishing/text'

// How times are written in a plan: the creator's own clock, without a zone.
const momentRe = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
const handleRe = /^[a-z0-9._]{1,30}$/

const shared = {
  caption: z.string(),
  title: z.string(),
  description: z.string(),
  tags: z.array(z.string()),
  visibility: z.enum(['public', 'unlisted', 'private']).nullable(),
  kids: z.boolean().nullable(),
  ai: z.boolean(),
  paid: z.boolean(),
  collaborators: z.array(z.string()),
}
// What the page shows to review. Accounts are PostDrop's own IDs.
export const plan = z.object({
  destinations: z
    .array(
      z.object({
        account: z.uuid(),
        // Nothing means as soon as the creator confirms.
        at: z.string().regex(momentRe).nullable(),
      }),
    )
    .max(50),
  ...shared,
  caption: z.string().max(2200),
  title: z.string().max(100),
  description: z.string().max(5000),
  tags: z.array(z.string().max(100)).max(100),
  collaborators: z.array(z.string().max(30)).max(3),
})
export type Plan = z.infer<typeof plan>

// What the model fills in. Limits are checked afterwards, so that it's told what
// to change instead of failing.
export const proposal = z.object({
  destinations: z.array(
    z.object({
      account: z.string().describe('From Accounts, as in a1'),
      at: z.string().nullable().describe('Local time, YYYY-MM-DDTHH:MM'),
    }),
  ),
  ...shared,
  caption: shared.caption.describe('Instagram caption'),
  title: shared.title.describe('YouTube title, at most 100 characters'),
  description: shared.description.describe('YouTube description'),
  tags: shared.tags.describe('YouTube tags, without #'),
  kids: shared.kids.describe('Whether it’s made for kids'),
  ai: shared.ai.describe('Label as made with AI'),
  paid: shared.paid.describe('Label as a paid promotion'),
  collaborators: shared.collaborators.describe('Instagram usernames'),
  note: z
    .string()
    .describe('One short sentence if something needs saying. Otherwise empty.'),
})

// What the page gets from each tool.
export type ChatMessage = UIMessage<
  never,
  never,
  {
    plan_post: {
      input: z.infer<typeof proposal>
      output: { plan: Plan; note: string }
    }
    save_memory: {
      input: { text: string; replaces: string | null }
      output: { id: string; text: string }
    }
    forget_memory: { input: { id: string }; output: { id: string } }
  }
>

const exists = (at: string) => {
  const d = new Date(at + 'Z')
  return !Number.isNaN(+d) && d.toISOString().startsWith(at)
}
// Turns what the model filled in into a plan, or says what's wrong with it.
export function settlePlan(
  { note: _, destinations, ...rest }: z.infer<typeof proposal>,
  accounts: Map<string, string>,
  now: string,
  // The times on the card, by account. A post that is out keeps its own, which
  // must not hold back a change to the others.
  kept = new Map<string, string | null>(),
): Plan {
  const refuse = (why: string): never => {
    throw Error(why)
  }
  if (!destinations.length) refuse('Choose at least one account.')
  const seen = new Set<string>()
  const list = destinations.map(({ account, at }) => {
    const id = accounts.get(account) ?? refuse(`There is no account ${account}.`)
    if (seen.has(id)) refuse(`${account} is listed twice. Each account gets a post once.`)
    seen.add(id)
    if (at !== null && !(momentRe.test(at) && exists(at)))
      refuse(`${at} isn’t a time. Write YYYY-MM-DDTHH:MM.`)
    // This very minute means right away.
    if (at === now) return { account: id, at: null }
    if (at !== null && at < now && kept.get(id) !== at)
      refuse(`${at} has passed. It is ${now}. If you worked it out wrong, correct it. If the creator named that day, ask for another time and don’t plan.`)
    return { account: id, at }
  })
  const collaborators = [
    ...new Set(rest.collaborators.map((x) => x.trim().replace(/^@/, '').toLowerCase())),
  ]
  const tags = [
    ...new Set(rest.tags.map((x) => x.trim().replace(/^#/, '')).filter(Boolean)),
  ]
  if (rest.caption.length > 2200) refuse('The caption is over 2200 characters.')
  if (crowded(rest.caption)) refuse('Use up to 30 hashtags and 20 mentions.')
  if (rest.title.length > 100) refuse('The title is over 100 characters.')
  if (/[<>]/.test(rest.title + rest.description))
    refuse('YouTube takes no < or > in the title and description.')
  if (byteLength(rest.description) > 5000) refuse('The description is too long.')
  if (tags.length > 100 || tags.some((x) => x.length > 100) || !fitsTags(tags))
    refuse('The tags are too long. YouTube allows 500 characters together.')
  if (collaborators.length > 3) refuse('Instagram allows up to 3 collaborators.')
  if (!collaborators.every((x) => handleRe.test(x)))
    refuse('A collaborator isn’t an Instagram username.')
  return { ...rest, destinations: list, tags, collaborators }
}
