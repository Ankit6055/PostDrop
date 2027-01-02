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
  // What was understood, which settlePlan holds the destinations to.
  named: z
    .array(z.enum(['instagram', 'youtube', 'account', 'other']))
    .describe('Everything the creator names to post to for this post, in this message and in earlier ones that no plan came of: each platform, other for a platform PostDrop doesn’t have, and account only if they write the name of an account, as in @name. What they say last counts. Everywhere and both mean instagram and youtube. Empty if nothing, or if they want their usual accounts.'),
  memory: z
    .string()
    .nullable()
    .describe('The saved preference that says which platforms or accounts to post to, as in m1. Null if none does.'),
  removed: z
    .array(z.string())
    .describe('Accounts of the current plan that the creator asks to take out, as in a1. Usually empty.'),
  destinations: z.array(
    z.object({
      account: z.string().describe('From Accounts, as in a1'),
      said: z
        .enum(['today', 'tonight', 'other'])
        .nullable()
        .describe('The day for it: today, tonight, or other for any other day, date or stretch of time, as in tomorrow, Monday or in 2 hours. Null if only an hour is given, or nothing.'),
      words: z
        .string()
        .nullable()
        .describe('The words that say so, copied exactly from the creator or a saved preference, as in "tomorrow". Never an hour. If it goes out right away, the words that ask for that, as in "now". Otherwise null if said is.'),
      at: z.string().nullable().describe('Local time, YYYY-MM-DDTHH:MM. Null only if no hour is given.'),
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
    .describe('One short sentence if something needs saying, in the language of the creator’s message. Otherwise empty.'),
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
    forget_memory: { input: { id: string; rest: string | null }; output: { id: string } }
  }
>

const exists = (at: string) => {
  const d = new Date(at + 'Z')
  return !Number.isNaN(+d) && d.toISOString().startsWith(at)
}
const nextDay = (now: string) =>
  new Date(Date.parse(now.slice(0, 10)) + 86400000).toISOString().slice(0, 10)
// An account by the name the model has for it.
type Known = {
  id: string
  provider: string
  label: string
  // Whether it's switched on for posts that name nothing.
  usual: boolean
}
// An hour as people write it: 6 pm, 339 p.m., 6 baje, 18 Uhr, 18h, 18:30, 18.30,
// at 6, noon. A date such as 10.1.2027 or 2027-01-10 isn't one.
const hourRe = new RegExp(
  [
    String.raw`\b\d{1,4}([:.]\d{2})?\s*([ap]\.?\s?m\b\.?|baje\b|बजे|uhr\b|o.?clock\b)`,
    String.raw`(?<![\d.])\d{1,2}[:.]\d{2}\b(?!\.?\d)`,
    String.raw`(?<![\d.]|\bin\s+)([01]?\d|2[0-4])\s?h(\d{2})?\b`,
    String.raw`\b(at|um)\s+\d{1,4}\b(?![-./:]?\d|\.$|\s*([ap]\.?\s?m\b|uhr|baje|बजे|o.?clock|h\b))`,
    String.raw`\b(noon|midnight)\b`,
  ].join('|'),
  'i',
)
// As in 2h or in 30 minutes. It can be a day too, as in 48h, so it's no hourRe.
const delayRe = /\bin\s+(\d+|an?|half an|one|two|three)\s*(h|hours?|hrs?|m|mins?|minutes?|stunden?|minuten?)\b/i
// A sentence that is an order to post then, in which hours stand in <>. Anything
// else near an hour may be its topic, and a bare number may count something.
const verbs = 'post|publish|upload|schedule|share'
const orderRe = new RegExp(
  [
    String.raw`(^|[.!?]\s*)((hey|hi|hello|there|ok|okay|so|now|please|pls|just|kindly|(can|could|would|will|shall|should|may) (you|we|i)|(i|we) (want|need)( you)? to|(i|we).?(d| would) like( you)? to|i wanna|let.?s|let us)[\s,]+)*`,
    String.raw`(${verbs})(\s+(${verbs}|this|it|that|video|reel|clip|short|shorts|on|in|to|instagram|insta|ig|youtube|yt|both|and|everywhere|please|today|tonight|tomorrow))*\s+`,
    String.raw`((at\s+|um\s+|@\s*)<([^>]*(m|baje|बजे|uhr|clock|h|noon|midnight)>|(?!9:16)[\d:.]+>(?=E))|<(at|um)([01]?\d|2[0-4]|(?!720|1440)([01]?\d|2[0-3])[0-5]\d)>(?=E)|${delayRe.source})`
      .replaceAll('E', String.raw`\s*($|[.,;!?]|(and|but|on|today|tonight|tomorrow|please|with)\b)`),
  ].join(''),
  'i',
)
// Only good for a second look, since a preference can be in any language.
const platforms = { instagram: /insta|\big\b|reels?\b/i, youtube: /youtube|\byt\b|shorts?\b/i }

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()

const isSaved = (memory: string | null, saved: Map<string, { text: string }>): memory is string =>
  memory !== null &&
  (saved.has(memory) || [...saved.values()].some((m) => plain(memory).endsWith(plain(m.text))))

const textOf = (memory: string, saved: Map<string, { text: string }>) =>
  saved.get(memory)?.text ?? memory

const mentions = (text: string, a: Known) =>
  platforms[a.provider as keyof typeof platforms].test(text) ||
  /\b(both|everywhere)\b/i.test(text) ||
  plain(text).includes(plain(a.label))

// Whether a preference rules the account out, as in "never post to YouTube".
// A "no" about something else, as in "post to both, no hashtags", doesn't.
const excludes = (text: string, a: Known) => {
  const label = plain(a.label).replace(/[^\p{L}\p{N}\s]/gu, '\\$&')
  const place = [platforms[a.provider as keyof typeof platforms].source, '\\b(both|everywhere)\\b', label].filter(Boolean).join('|')
  return new RegExp(
    `\\b(never|not|no|don.?t|except|without|avoid|skip|instead of)(\\s+(post|upload|publish|share|posting|uploading|publishing|sharing|to|on|for|my|any|anything|the|it|them|videos?|reels?|instagram|youtube|and|or))*\\s+(${place})`,
  ).test(plain(text))
}

// Whether a preference is about where to post, as far as its words tell. One
// like "YouTube videos are public" isn't.
const saysWhere = (text: string, accounts: Map<string, Known>) =>
  /\b(post|upload|publish|share|only)\b/i.test(text) &&
  [...accounts.values()].some((a) => mentions(text, a))

// The card only shows where a new post goes, so this says which accounts the
// creator would expect there and won't find.
export function leftOut(
  { note, named, memory }: z.infer<typeof proposal>,
  plan: Plan,
  accounts: Map<string, Known>,
  saved: Map<string, { text: string }>,
  // Why a platform can't be posted to now.
  reasons: Map<string, string>,
) {
  const all = [...accounts.values()]
  const there = (provider: string) =>
    all.some((a) => a.provider === provider && plan.destinations.some((d) => d.account === a.id))
  const text = !named.length && isSaved(memory, saved) ? textOf(memory, saved) : ''
  const chosen = !!text && saysWhere(text, accounts)
  const expected = (a: Known) => {
    if (!named.length && !chosen) return a.usual && !plan.destinations.some((d) => d.account === a.id)
    // One account of a platform can be all they meant.
    if (there(a.provider)) return false
    const meant = chosen
      ? reasons.has(a.provider) && mentions(text, a) && !excludes(text, a)
      : named.some((x) => x === a.provider)
    return meant && (a.usual || !all.some((b) => b.usual && b.provider === a.provider))
  }
  return all
    .filter(expected)
    .map((a) => {
      const name = `${a.label} (${a.provider === 'youtube' ? 'YouTube' : 'Instagram'})`
      const why = !note.trim() && reasons.get(a.provider)
      return why ? `Left out: ${name}. ${why.replace(/\.$/, '')}.` : `Left out: ${name}.`
    })
    .join(' ')
}

// Turns what the model filled in into a plan, or says what's wrong with it.
export function settlePlan(
  { note: _, named, memory, removed, destinations, ...rest }: z.infer<typeof proposal>,
  accounts: Map<string, Known>,
  now: string,
  // What the creator said in this conversation, and has saved, by its name.
  heard: {
    said: string
    last: string
    // Since the last plan, if there was one, so about this post.
    lately?: string
    saved: Map<string, { text: string }>
    // What the model was asked to look at again in this answer. What it stands
    // by then counts, since words can't be told apart for certain.
    asked?: Set<string>
    // Platforms that can't take this video, or aren't open yet.
    barred?: string[]
    // No try is left. A plan with a flaw that the card shows then beats none.
    final?: boolean
  },
  // The card as it is now, if there is one.
  current: Pick<Plan, 'destinations'> | null = null,
): Plan {
  const refuse = (why: string): never => {
    throw Error(why)
  }
  // The model often writes the name instead, which is as good if only one has it.
  const find = (ref: string) => {
    const same = [...accounts.values()].filter((a) => plain(a.label) === plain(ref))
    return (
      accounts.get(ref) ??
      (same.length === 1 ? same[0] : undefined) ??
      refuse(`There is no account ${ref}. Write one of ${[...accounts.keys()].join(', ')}.`)
    )
  }
  const kept = new Map(current?.destinations.map((d) => [d.account, d.at]))
  const seen = new Set<string>()
  // The model sometimes takes a day for granted. Then it can't quote it.
  const sources = plain(
    [heard.said, ...[...heard.saved.values()].map((m) => m.text)].join(' | '),
  )
  // 10.12 can be a day or an hour. It's the day if the plan is for that one. With
  // no time in the plan, the last dot of 10.12. tells.
  const isDate = (words: string, at: string | null) => {
    const found = words.match(/^\D*(\d{1,2})\.(\d{1,2})(\.?)\D*$/)
    if (found && at === null)
      return !!found[3] && Math.min(+found[1], +found[2]) <= 12 && Math.max(+found[1], +found[2]) <= 31
    const date = at?.slice(5, 10)
    const two = (x: string) => x.padStart(2, '0')
    return !!found && !!date && [1, 2].some((i) => `${two(found[i])}-${two(found[3 - i])}` === date)
  }
  const quoted = (words: string | null, at: string | null = null) =>
    !!words &&
    (isDate(words, at) ||
      (!hourRe.test(words) && /\p{L}|\d[-/]\d|\d\.\d+\./u.test(words))) &&
    sources.includes(plain(words))
  // An hour in the text the creator wrote for the post says nothing about when
  // it goes out. What the model made up itself is no excuse.
  const alike = (text: string) =>
    plain(text.replace(/[<>]/g, '')).replace(/[\s.!]+$/, '').replace(new RegExp(hourRe, 'gi'), (hour) =>
      `<${hour.replace(/[\s.]|:00/g, '')}> `,
    ).replace(/\s+/g, ' ').replace(/[\s.!]+$/, '')
  let request = alike(heard.last)
  for (const text of new Set([rest.description, rest.caption, rest.title].map(alike)))
    if (text) request = request.replace(text, () => '')
  const timed = request.includes('<') || delayRe.test(request)
  const ordered = orderRe.test(request)
  // Once one account has the hour, the others may be meant to go out right away.
  const firm = ordered && destinations.every((d) => d.at === null)
  const untimed = destinations
    .filter(
      ({ words, at }) =>
        at === null &&
        !(quoted(words) && !isDate(words!, null) && !delayRe.test(words!) && plain(heard.last).includes(plain(words!))),
    )
    .map(({ account }) => ({ account, id: find(account).id }))
    // On the card it may go out right away already, which only an order changes.
    .filter((d) => ordered || kept.get(d.id) !== null)
  const chosen = isSaved(memory, heard.saved)
  // The card can't be confirmed with an account that can't take the video.
  const unfit = destinations.filter((d) => {
    const { id, provider } = find(d.account)
    return heard.barred?.includes(provider) && !kept.has(id) && !heard.asked?.has('unfit ' + id)
  })
  if (unfit.length && heard.asked && !heard.final) {
    const fit = destinations
      .filter((d) => {
        const { id, provider } = find(d.account)
        // A name for a single account doesn't tell its platform.
        const meant = kept.has(id) || !named.length || named.includes('account') || named.some((x) => x === provider)
        return meant && !heard.barred?.includes(provider)
      })
      .map((d) => d.account)
    for (const d of unfit) heard.asked.add('unfit ' + find(d.account).id)
    refuse(`${unfit.map((d) => d.account).join(' and ')} can’t be posted to now, for the reason given with the video or the account. ${fit.length ? `Plan only ${fit.join(' and ')}, which can be posted to, and say in note why the rest is left out` : 'Don’t plan, and say why in text'}.`)
  }
  // This comes before the hours, so that those are asked about for all accounts
  // at once.
  if (!current && !named.length && !heard.final && heard.asked) {
    const given = destinations.map((d) => find(d.account))
    const missing = [...accounts]
      .filter(([, a]) => a.usual && !heard.barred?.includes(a.provider) && !given.some((g) => g.id === a.id))
      .map(([ref]) => ref)
    // The model sometimes gives a preference about something else, which must not
    // decide where the post goes.
    const text = chosen ? textOf(memory, heard.saved) : ''
    if (chosen && (missing.length || given.some((g) => !g.usual)) && !saysWhere(text, accounts) && !heard.asked.has('where ' + text)) {
      heard.asked.add('where ' + text)
      // Asked here too, since each question costs a try.
      for (const g of given) heard.asked.add(text + ' ' + g.id)
      refuse(`Does the saved preference "${text}" say to post to ${destinations.map((d) => d.account).join(' and ')}? If so, send the same plan again. If not, memory is null, and the post goes to every default and nowhere else. Only if the creator left one out themselves, put the platforms they asked for in named.`)
    }
    if (!chosen && !heard.asked.has('missing') && given.length && given.every((g) => g.usual) && missing.length) {
      heard.asked.add('missing')
      refuse(`named is empty, so this goes to every default, but ${missing.join(' and ')} isn’t in destinations. Add it. Only if the creator left it out themselves, send the same plan again, or put the platforms they asked for in named.`)
    }
  }
  let list = destinations.map(({ account, said: claimed, words, at }) => {
    const said = quoted(words, at) ? claimed : null
    const { id, provider, usual } = find(account)
    if (seen.has(id)) refuse(`${account} is listed twice. Each account gets a post once.`)
    seen.add(id)
    const place = { ref: account, provider, usual, account: id }
    if (at !== null && !(momentRe.test(at) && exists(at)))
      refuse(`${at} isn’t a time. Write YYYY-MM-DDTHH:MM.`)
    const day = said === 'today' || said === 'tonight'
    if (at === null && said && !current)
      refuse('The creator named the day. Give their time if it’s still ahead. If it has passed, or they gave none, ask for one in text and don’t plan. If they named no day and want it out right away, said is null.')
    // Nothing is as hard to take back as a post that went out hours early. All
    // accounts are asked about at once, since each question costs a try.
    if (timed && untimed.some((d) => d.id === id) && (firm || !heard.asked?.has('now ' + id))) {
      for (const d of untimed) heard.asked?.add('now ' + d.id)
      const which = untimed.map((d) => d.account).join(' and ')
      if (firm)
        refuse(`The creator gave an hour to post, and the plan has none for ${which}, so that would go out right away. Put the hour in at. If they do want ${which} out right away, copy their words for that into words.`)
      refuse(`The creator seems to give an hour, and the plan has none for ${which}, so that would go out right away. If that hour is when to post, put it in at. Only if it is about something else, as in a price or a caption, or they do want ${which} out right away, send the same plan again.`)
    }
    // A post that is out keeps its time, which must not hold back a change to
    // the others.
    if (at === null || kept.get(id) === at) return { ...place, at }
    // This very minute means right away.
    if (at === now) return { ...place, at: null }
    // An hour alone means the next time it's that hour.
    const hour = at.slice(10)
    const next = (hour > now.slice(10) ? now.slice(0, 10) : nextDay(now)) + hour
    if (!claimed && !current && at < now)
      refuse(`${at} has passed, and the creator gave no day for ${account}, so that hour means ${next}. Plan that without asking. Only if they did name a day, ask for another time.`)
    if (at < now)
      refuse(`${at} has passed. It is ${now}. If you worked it out wrong, correct it. If the creator named that day, ask for another time and don’t plan.`)
    // A night goes on into the next day, and today ends with midnight.
    const end = `${nextDay(now)}T${said === 'tonight' ? '05:59' : '00:00'}`
    if (day && !current && at > end)
      refuse(`The creator said ${said}, and ${at} isn’t. If that time has passed today, ask for another time in text and don’t plan.`)
    if (!said && !current && at !== next)
      refuse(`The creator gave no day for ${account}, so that hour means ${next}, and not ${at}. If they did give a day, now or earlier, put it in said, and copy only its words, without the hour.`)
    return { ...place, at }
  })
  if (current) {
    // What nobody asked to take out stays, since leaving it out would cancel it.
    const out = new Set(removed.map((ref) => find(ref).id))
    for (const { id, provider, usual } of accounts.values())
      if (kept.has(id) && !seen.has(id) && !out.has(id))
        list.push({ ref: id, provider, usual, account: id, at: kept.get(id)! })
    list = list.filter((d) => !out.has(d.account))
  } else if (!named.length && memory !== null && chosen) {
    // Chosen for good, so neither what is switched on nor named decides.
    const text = textOf(memory, heard.saved)
    const meant = (x: string) => platforms[x as keyof typeof platforms].test(text)
    const extra = list.filter((d) => !d.usual && !meant(d.provider) && !heard.asked?.has(text + ' ' + d.account))
    if (extra.length && !heard.final && list.some((d) => meant(d.provider))) {
      for (const d of extra) heard.asked?.add(text + ' ' + d.account)
      refuse(`Does the saved preference "${text}" say to post to ${extra.map((d) => d.ref).join(' and ')} too? If so, send the same plan again. If not, take it out of destinations.`)
    }
  } else if (!named.length) {
    // What the creator switched off has to be named.
    const off = list.filter((d) => !d.usual).map((d) => d.ref)
    if (!list.length) refuse('Choose at least one account, or ask in text where to post.')
    if (off.length)
      refuse(`${off.join(' and ')} isn’t a default, and the creator switched it off. This message doesn’t say where to post, so plan it again with only the defaults. If a saved preference says to post there, put that in memory instead. If no default is left, ask in text where to post.`)
  } else if (!named.includes('account')) {
    // The defaults are only for posts that name nothing. Which of the two is
    // wrong only the conversation tells, so nothing is left out in silence.
    const asked = new Set<string>(named)
    const extra = [...new Set(list.map((d) => d.provider))].filter((x) => !asked.has(x))
    const off = list.filter((d) => !d.usual && !heard.asked?.has('off ' + d.account))
    const { lately } = heard
    if (lately !== undefined && !extra.length && off.length && !Object.values(platforms).some((x) => x.test(lately))) {
      for (const d of off) heard.asked?.add('off ' + d.account)
      refuse(`The creator switched off ${off.map((d) => d.ref).join(' and ')}. Did they ask for it since the last plan, as in "both"? If so, send the same plan again. If they only named it for an earlier post, or named nothing, leave named empty and plan only the defaults.`)
    }
    if (extra.length)
      refuse(`The plan has ${extra.join(' and ')}, and named doesn’t. If the creator asked for it, in this message or an earlier one that no plan came of, put it in named too. Otherwise take it out of destinations. If nothing is left, don’t plan, and say why in text.`)
  }
  if (!list.length) refuse('Choose at least one account.')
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
  return {
    ...rest,
    destinations: list.map(({ account, at }) => ({ account, at })),
    tags,
    collaborators,
  }
}

// Whether both would post the same. The order of accounts doesn't matter.
export function samePlan(a: Plan, b: Plan) {
  const flat = (p: Plan) =>
    JSON.stringify(
      Object.entries({
        ...p,
        destinations: p.destinations.map((d) => `${d.account} ${d.at}`).toSorted(),
      }).toSorted(([x], [y]) => x.localeCompare(y)),
    )
  return flat(a) === flat(b)
}
