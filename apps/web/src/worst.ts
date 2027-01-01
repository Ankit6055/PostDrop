// Development and previews only: feeds the studio made-up data at the network boundary, to
// see what real people's data does to it. Open /?data=worst to start.
import type { User } from './studio/account'
import type { Account, Accounts } from './accounts/accounts'
import type { Job } from './publishing/delivery'
import { empty, type Draft, type Post } from './compose/draft'
import type { Video } from './studio/studio'
import { stopKeeping } from './shared/last'
import * as stats from '../../api/src/insights/sample'
import type {
  Audience,
  Days,
  Detail,
  Latest,
  Overview,
  Post as Shown,
  Posts,
  Stories,
} from '../../api/src/insights/statistics'
import type { ChatMessage } from './assistant/plan'
import type { Memory } from './assistant/memory'
import * as sample from '../../api/src/videos/sample'
import type { Reply } from '../../api/src/videos/types'

const states = {
  demo: 'Demo data',
  worst: 'Worst case',
  empty: 'Empty',
  one: 'One',
  many: '500 rows',
  slow: 'Loading',
  numbers: 'Loading numbers',
}
type State = keyof typeof states
type Answer =
  | Overview
  | Posts
  | Detail
  | Latest
  | Audience
  | Days
  | Stories
type Data = {
  user: User
  accounts: Accounts
  // Profile pictures, by the account's ID.
  pictures?: Record<string, string>
  posts: Post[]
  jobs: Job[]
  // Shapes the statistics of an account, or fails for it.
  stats?: (a: Account, answer: Answer) => object | null
  // What YouTube has about a video, by the end of the address.
  tools?: Record<string, object>
}

const now = Date.now()
const unsent = { published: [], partly: false, done: false }
const day = 86400000
const draft = (d: Partial<Draft>): Draft => ({ ...empty, ...d })
const account = (
  provider: Account['provider'],
  id: string,
  label: string,
  rest: Partial<Account> = {},
): Account => ({
  provider,
  id,
  label,
  external: id,
  expires: now + 50 * day,
  ...rest,
})
let made = 0
const job = (a: Account, status: string, rest: Partial<Job> = {}): Job => ({
  id: 'job-' + made++,
  post: 'post-0',
  provider: a.provider,
  external: a.external,
  label: a.label,
  title: 'Sunrise hike',
  status,
  version: 1,
  due: now + 2 * day,
  reason: '',
  fix: null,
  link: '',
  remote: '',
  updated: now - 3600000,
  gone: 0,
  outdated: false,
  dropped: false,
  uploaded: null,
  again: null,
  ...rest,
})

// A day counted from today, at a time of day.
const at = (days: number, hours: number, minutes = 0) => {
  const d = new Date(now)
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + days,
    hours,
    minutes,
  ).getTime()
}

const kind = (): Data => {
  const ig = account('instagram', '17841400000000001', '@jane.travels')
  const yt = account('youtube', 'UC1234567890', 'Jane Travels @janetravels', {
    email: 'jane@example.com',
    extras: ['manage', 'revenue'],
  })
  return {
    user: {
      id: 'u',
      name: 'Jane Doe',
      email: 'jane@example.com',
      createdAt: new Date(now - 90 * day),
    },
    accounts: { mode: 'demo', accounts: [ig, yt], pending: [] },
    pictures: { [ig.id]: '/daybreak.webp', [yt.id]: '/dusk.webp' },
    posts: [0, 1, 2].map((i) => ({
      ...unsent,
      id: 'post-' + i,
      name: 'hike.mp4',
      updated: now - i * day,
      draft: draft({
        title: ['Sunrise hike', 'Lake swim', 'Camp dinner'][i],
        caption: 'Worth the early start.',
        privacy: 'public',
        audience: 'general',
      }),
    })),
    jobs: [
      job(ig, 'scheduled', { due: at(2, 18) }),
      job(yt, 'scheduled', { due: at(2, 18) }),
      job(ig, 'scheduled', { post: 'post-1', title: 'Lake swim', due: at(1, 9) }),
      ...[-11, -8, -6, -3, -2, -1].flatMap((d, i) =>
        [ig, yt].map((a) =>
          job(a, 'published', {
            post: 'old-' + d,
            title: ['Packing list', 'Hut night', 'Ridge walk'][i % 3],
            link: 'https://example.com/1',
            due: at(d, i % 2 ? 18 : 9, 30),
            updated: at(d, i % 2 ? 18 : 9, 31),
            cover: 'cover-' + (i % 3),
          }),
        ),
      ),
      job(yt, 'failed', {
        post: 'post-2',
        title: 'Camp dinner',
        reason: 'YouTube didn’t accept the video.',
        due: at(-1, 20),
        updated: at(-1, 20, 1),
      }),
    ],
  }
}

const caption =
  'Đặng Thị Ngọc Hân và tôi dậy lúc 4 giờ sáng 🌄\n\n' +
  'Full route: https://example.com/routes/alps/2026/tre-cime-di-lavaredo-loop?ref=reel&utm_source=instagram\n' +
  '#dolomites #sunrisehikesofinstagram #tresCimesDeLavaredoWanderung <b>not bold</b> &amp;\n' +
  'We packed light, started before dawn and still met a queue at the top. '.repeat(
    18,
  )
const worst = (): Data => {
  // The longest names each platform allows, and the shortest.
  const ig = [
    account('instagram', '17841400000000001', '@aleksandra.wisniewska_kowalczyk'),
    // Its statistics can't be read.
    account('instagram', '17841400000000002', '@j', {
      insights: false,
      expires: now - day,
      problem: 'reconnect',
    }),
    account('instagram', '17841400000000003', '@northwind.outdoor.adventures_eu', {
      expires: now + 2 * day,
    }),
  ]
  const yt = [
    account(
      'youtube',
      'UCzWQYlVnPzPyN4rJ0sKx9bA',
      'Christopher Alexander Montgomery III: Alpine Journeys, Camping & Outdoor Cooking @christophermontgomeryalpinejo',
      {
        email:
          'christopher.alexander.montgomery.the.third@northwind-industries-holdings.example.com',
        extras: ['manage'],
      },
    ),
    account('youtube', 'UCaWQYlVnPzPyN4rJ0sKx9bB', '👩🏽‍💻 Priya ', { email: '' }),
    account('youtube', 'UCbWQYlVnPzPyN4rJ0sKx9bC', 'نور الهدى عبد الرحمن \u200e@noor', {
      problem: 'reconnect',
    }),
  ]
  const title =
    'Donaudampfschifffahrtsgesellschaftskapitän erklärt: Benachrichtigungseinstellungen & 3 Tipps! #shorts'.slice(
      0,
      100,
    )
  const name =
    'Q3 Board Deck — FINAL (revised) v12 [approved by legal]_IMG_20250914_183022_HDR_portrait_edited_edited_export-for-instagram.mov'
  const text = {
    title,
    caption,
    description: caption,
    privacy: 'unlisted',
    audience: 'general',
    // One image that is gone, and one that doesn't fit.
    cover: { id: 'gone', frame: { video: 'video', at: 5999.9 } },
    thumbnail: { id: 'wide', frame: null },
    // Every option, each as long as it can be.
    reel: {
      trial: '' as const,
      feed: false,
      collaborators: [
        'aleksandra.wisniewska_kowalczy',
        'northwind.outdoor.adventures_e',
        'j',
      ],
      ai: true,
    },
    short: {
      tags: [
        'customer-feedback-from-enterprise-onboarding-and-everything-else-we-heard-this-quarter-in-the-alps',
        'رحلة إلى الجبال',
        '王秀英',
        'x',
        ...Array.from({ length: 14 }, (_, i) => 'sunrise hike ' + (i + 1)),
      ],
      ai: true,
      paid: true,
      partner: '@northwind.outdoor.adventures_e',
    },
  }
  const channels = [...ig, ...yt].map((a, i) => ({
    provider: a.provider,
    id: a.id,
    custom: i === 4 ? { ...text, title: '🦊' } : null,
  }))
  const ready = draft({
    ...text,
    // YouTube takes no < or >, and counts bytes.
    description: caption.replace(/<.?b>/g, ''),
    channels: channels.map((c) => ({ ...c, custom: null })),
  })
  const reason =
    'The outcome is unclear. Check the platform before you try again, so nothing is published twice.'
  const huge = (x: number | null) => x && x * 98765
  // A length or a share can't be that high.
  const most = (stats: Record<string, number | null>) =>
    Object.fromEntries(
      Object.entries(stats).map(([k, v]) => [
        k,
        ['watched', 'percent', 'skipped'].includes(k) ? v : huge(v),
      ]),
    )
  const many = (list: { key: string; value: number }[] = []) =>
    list.map((x) => ({ ...x, value: huge(x.value)! }))
  const shapeOf = (p: Shown, i: number): Shown => ({
    ...p,
    title: p.kind === 'story' ? '' : [caption, '', title, 'نور الهدى'][i % 4],
    link: 'https://example.com/' + i,
    image: i % 2 ? 'https://example.com/missing.jpg' : '',
    ...(p.by && { by: 'northwind.outdoor.adventures_e' }),
    state: (['private', 'unlisted', undefined, 'live'] as const)[i % 4],
    stats: i
      ? { ...most(p.stats), ...(i % 4 === 3 && { watching: 1234567 }) }
      : Object.fromEntries(Object.keys(p.stats).map((k) => [k, null])),
  })
  const said = (id: string, author: string): Reply => ({
    id,
    author,
    text: caption,
    at: now - 400 * day,
  })
  const long = '@christophermontgomeryalpinejo'
  return {
    tools: {
      '': { title, description: caption, tags: text.short.tags, link: '' },
      comments: {
        next: 'more',
        comments: [
          {
            ...said('c1', long),
            likes: 1234567,
            open: true,
            replies: [said('c1.1', '@j'), said('c1.2', long)],
          },
          { ...said('c2', '‎@نور'), text: '🦊', likes: 1, open: false, replies: [] },
        ],
      },
      playlists: {
        playlists: Array.from({ length: 50 }, (_, i) => ({
          id: 'PL' + i,
          title: i % 3 ? title + i : '',
        })),
      },
      captions: {
        captions: ['zh-Hant', 'es-419', 'xx-unknown'].map((language, i) => ({
          id: language,
          language,
          name: i ? title : '',
          automatic: true,
        })),
      },
    },
    stats: (a, answer) => {
      if (a.insights === false) return null
      const nothing = a === yt[1]
      if ('readings' in answer)
        return {
          ...answer,
          problem: 'YouTube’s limit for today is used up. It starts over at midnight Pacific time.',
          post: shapeOf(answer.post, 2),
          now: most(answer.now),
          readings: answer.readings.map((x, i) => ({
            ...x,
            views: huge(x.views),
            likes: i % 7 === 3 ? null : huge(x.likes),
          })),
          // As if it had been a live stream.
          ...(answer.stats && {
            stats: { ...most(answer.stats), average: 1234567, peak: 9876543 },
          }),
          sources: many(answer.sources),
          searches: answer.searches?.map((x, i) => ({
            key: i ? 'نور الهدى' : title,
            value: huge(x.value)!,
          })),
          countries: many(answer.countries),
          cities: many(answer.cities),
          moments: answer.moments?.map((m, i) => ({
            ...m,
            at: m.at * 1000,
            watching: i ? m.watching : 1234,
            against: i % 5 ? m.against : null,
          })),
          // With days that are missing.
          reach: answer.reach
            ?.filter((_, i) => i % 6 !== 2)
            .map((x) => ({ ...x, impressions: huge(x.impressions)! })),
        }
      if ('crowds' in answer)
        return a === ig[2]
          ? {
              crowds: { followers: {}, reached: {}, engaged: {} },
              online: [],
            }
          : {
              online: answer.online.map((n, i) => (i % 5 ? huge(n) : null)),
              crowds: Object.fromEntries(
                Object.entries(answer.crowds).map(([who, people]) => [
                  who,
                  {
                    ...people,
                    cities: people.cities.map((c, i) => ({
                      ...c,
                      key: i ? c.key : title,
                    })),
                  },
                ]),
              ),
            }
      if ('left' in answer)
        return {
          ...answer,
          daily: Object.fromEntries(
            Object.entries(answer.daily).map(([k, list]) => [
              k,
              list.map((v, i) => (i % 4 === 1 ? null : huge(v))),
            ]),
          ),
        }
      if ('posts' in answer)
        return nothing
          ? {
              ...answer,
              posts: [],
              more: false,
              followers: null,
              views: null,
              ...('earlier' in answer && { earlier: [] }),
            }
          : {
              ...answer,
              more: true,
              posts: answer.posts.map(shapeOf),
              ...('earlier' in answer && {
                all: 100,
                earlier: answer.earlier.map(shapeOf),
                problem:
                  'Some of these numbers are missing. Instagram’s limit for reading statistics is used up. Try again in an hour.',
              }),
              ...('followers' in answer && {
                followers: 1234567890,
                ...(answer.views && { views: huge(answer.views) }),
                ...(answer.day && { day: most(answer.day) }),
              }),
            }
      // Nothing at all, as for a new account.
      if (nothing)
        return {
          from: answer.from,
          to: answer.to,
          followers: null,
          totals: {},
          daily: { views: answer.daily.views.map(() => null) },
          sources: [],
        }
      return {
        ...answer,
        // Some of it is missing, or all of it is from an earlier time.
        ...(a === ig[0]
          ? {
              problem:
                'Some of this is missing or a bit older, since it couldn’t be read just now. PostDrop tries again in a few minutes.',
              missing: ['places', 'followers'],
            }
          : {
              old: true,
              code: a === ig[2] ? 'busy' : 'reconnect',
              problem:
                a === ig[2]
                  ? 'Instagram’s limit for reading statistics is used up. Try again in an hour.'
                  : 'Reconnect this account to see its statistics.',
            }),
        followers: a === ig[2] ? 1 : 1234567890,
        ...(a.provider === 'youtube'
          ? { hidden: true }
          : !answer.rolling && {
              without: [answer.from, answer.to].map((day) => ({
                from: day,
                to: day,
              })),
            }),
        totals: Object.fromEntries(
          Object.entries(answer.totals).map(([k, t]) => [
            k,
            ['percent', 'watched'].includes(k)
              ? { now: 100, before: 0 }
              : { now: huge(t.now), before: 3 },
          ]),
        ),
        daily: Object.fromEntries(
          Object.entries(answer.daily).map(([k, list]) => [
            k,
            list.map((v, i) => (i % 5 === 2 ? null : huge(v))),
          ]),
        ),
        sources: answer.sources.map((s, i) => ({
          key: i ? s.key : 'SOMETHING_ENTIRELY_NEW_FROM_THE_PLATFORM',
          value: huge(s.value)!,
        })),
        places: [],
        interacted: many(answer.interacted),
        interactors: many(answer.interactors),
        devices: many(answer.devices),
        services: many(answer.services),
        sites: answer.sites?.map((x, i) => ({
          key: i ? x.key : 'averyveryverylongwebsiteaddress.photography.example.com',
          value: huge(x.value)!,
        })),
        countries: answer.countries?.map((c, i) => ({
          key: ['GS', 'ZZ', 'XK'][i] ?? c.key,
          value: huge(c.value)!,
        })),
        formats: answer.formats?.flatMap((f) => [
          { ...f, stats: most(f.stats) },
          ...(f.key === 'video'
            ? [{ key: 'other', stats: { ...f.stats, watched: null } }]
            : []),
        ]),
        cities: many(answer.cities),
        searches: answer.searches?.map((x, i) => ({
          key: [title, 'نور الهدى'][i] ?? x.key,
          value: huge(x.value)!,
        })),
        subscribed: answer.subscribed?.map((x) => ({
          ...x,
          value: huge(x.value)!,
        })),
      }
    },
    // One that is gone, and one that isn't square.
    pictures: { [ig[0].id]: '/missing.jpg', [yt[0].id]: '/journeys.webp' },
    user: {
      id: 'u',
      name: 'Aleksandra Wiśniewska-Kowalczyk Montgomery III',
      email: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com',
      image: '/missing.jpg',
      createdAt: new Date(now - 1200 * day),
    },
    accounts: {
      mode: 'demo',
      accounts: [...ig, ...yt],
      pending: [
        {
          id: 'pending',
          provider: 'youtube',
          label: yt[0].label,
          external: 'UCdWQYlVnPzPyN4rJ0sKx9bD',
          account: yt[1].id,
        },
      ],
    },
    posts: [
      {
        ...unsent,
        id: 'post-0',
        name,
        updated: now,
        draft: draft({ ...text, channels }),
        published: ['instagram', 'youtube'],
      },
      { ...unsent, id: 'post-1', name, updated: now - 400 * day, draft: draft({}) },
      { ...unsent, id: 'post-2', name, updated: now, draft: draft({ title: '   ' }) },
      { ...unsent, id: 'post-3', name: 'a.mp4', updated: now, draft: draft({ title: 'J' }), partly: true },
      {
        ...unsent,
        id: 'post-4',
        name: 'x.mp4',
        updated: now,
        draft: draft({ title: '<script>alert(1)</script> &amp; **bold**' }),
      },
      {
        ...unsent,
        id: 'post-5',
        name: 'x.mp4',
        updated: now,
        draft: draft({ title: 'نور الهدى: رحلة إلى الجبال!' }),
      },
      // Ready to go out, with everything filled in.
      { ...unsent, id: 'post-6', name, updated: now, draft: ready },
      // Only in the history.
      {
        ...unsent,
        id: 'everywhere',
        name,
        updated: now,
        draft: draft({ ...text, channels }),
        done: true,
      },
    ],
    jobs: [
      job(ig[0], 'processing', { title: name }),
      job(ig[1], 'scheduled', { title: name, outdated: true }),
      job(yt[0], 'uploading', { title, uploaded: 99 }),
      job(yt[1], 'attention', { title: '🦊', reason, fix: 'resume' }),
      job(yt[2], 'attention', {
        title,
        reason: 'Reconnect this account to continue.',
        fix: 'reconnect',
      }),
      job(ig[2], 'failed', { title: name, reason }),
      job(yt[0], 'published', {
        post: 'post-3',
        title,
        link: 'https://example.com/shorts/1',
      }),
      job(yt[0], 'scheduled', {
        post: 'post-4',
        external: 'gone',
        label: '',
        title: '',
        due: now + 400 * day,
      }),
      job(ig[0], 'canceled', { post: 'gone', gone: 1, title: name }),
      // One post for every account, each in another state.
      ...[...ig, ...yt].map((a, i) =>
        job(a, ['published', 'failed', 'attention', 'scheduled'][i % 4], {
          post: 'everywhere',
          title: a.provider === 'youtube' ? title : name,
          due: at(2, 12),
          updated: now - i * day,
          // One that is gone, and one that doesn't fit.
          cover: ['gone', 'wide'][i],
          outdated: true,
          reason: i % 4 === 1 || i % 4 === 2 ? reason : '',
          fix: i % 4 === 2 ? 'reconnect' : null,
          link: i % 4 ? '' : 'https://example.com/shorts/1',
        }),
      ),
      job(yt[2], 'scheduled', {
        post: 'post-5',
        title: 'نور الهدى: رحلة إلى الجبال!',
        due: at(3, 18),
      }),
      // A crowded day, with posts at the same minute and around midnight.
      ...[0, 0, 0, 5, 20, 40, 700, 720, 1438, 1439].map((minutes, i) =>
        job(i % 2 ? yt[0] : ig[0], i % 3 ? 'scheduled' : 'published', {
          post: 'crowd-' + i,
          title: i % 4 ? title : '',
          due: at(1, 0, minutes),
        }),
      ),
    ],
  }
}

const make: Record<State, () => Data> = {
  demo: kind,
  worst,
  slow: kind,
  numbers: kind,
  empty: () => ({
    ...kind(),
    accounts: { mode: 'demo', accounts: [], pending: [] },
    posts: [],
    jobs: [],
  }),
  one: () => {
    const data = kind()
    data.user.name = 'J'
    data.user.email = 'a@b.test'
    data.accounts.accounts.pop()
    // Every number is one too.
    const single = (n: number | null) => n && 1
    data.stats = (_, answer) =>
      'readings' in answer || 'crowds' in answer || 'left' in answer
        ? answer
        : 'posts' in answer
        ? {
            ...answer,
            more: false,
            older: undefined,
            posts: answer.posts.slice(0, 1).map((p) => ({
              ...p,
              stats: Object.fromEntries(
                Object.entries(p.stats).map(([k, v]) => [k, single(v)]),
              ),
            })),
          }
        : {
            ...answer,
            followers: 1,
            totals: Object.fromEntries(
              Object.entries(answer.totals).map(([k, t]) => [
                k,
                { now: single(t.now), before: single(t.before) },
              ]),
            ),
            daily: Object.fromEntries(
              Object.entries(answer.daily).map(([k, list]) => [
                k,
                list.map(single),
              ]),
            ),
          }
    return { ...data, posts: [data.posts[0]], jobs: [data.jobs[0]] }
  },
  many: () => {
    const data = worst()
    return {
      ...data,
      posts: Array.from({ length: 500 }, (_, i) => ({
        ...data.posts[i % 6],
        id: 'post-' + i,
      })),
      // The API returns at most 500.
      jobs: Array.from({ length: 500 }, (_, i) => ({
        ...data.jobs[i % 9],
        id: 'job-' + i,
        post: 'post-' + i,
      })),
    }
  },
}

// What the assistant answers, as the AI SDK sends it.
function answer(accounts: Account[], long: boolean) {
  const words = 'Supercalifragilisticexpialidocious_and_more '
  const output: Extract<
    ChatMessage['parts'][number],
    { type: 'tool-plan_post'; state: 'output-available' }
  >['output'] = {
    plan: {
      destinations: accounts.map((a, i) => ({
        account: a.id,
        at: i % 3 ? null : `2030-12-${String(10 + i)}T22:00`,
      })),
      caption: long ? words.repeat(12) : 'Worth the early start.',
      title: long ? 'W'.repeat(100) : 'Sunrise hike',
      description: long ? words.repeat(20) : '',
      tags: long ? ['w'.repeat(90), 'hike'] : [],
      visibility: long ? null : 'public',
      kids: long ? null : false,
      ai: true,
      paid: false,
      collaborators: long ? ['a'.repeat(30), 'b'.repeat(30)] : [],
    },
    note: long ? words.repeat(3) : 'LinkedIn isn’t supported yet.',
  }
  const memory = { id: 'm', text: long ? words.repeat(6) : 'Label videos as made with AI.' }
  const parts = [
    { type: 'start' },
    { type: 'tool-input-available', toolCallId: 'c1', toolName: 'save_memory', input: {} },
    { type: 'tool-output-available', toolCallId: 'c1', output: memory },
    { type: 'tool-input-available', toolCallId: 'c2', toolName: 'plan_post', input: {} },
    { type: 'tool-output-available', toolCallId: 'c2', output },
    { type: 'finish' },
  ]
  return new Response(
    parts.map((p) => `data: ${JSON.stringify(p)}\n\n`).join('') + 'data: [DONE]\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } },
  )
}

export function start() {
  const chosen = new URLSearchParams(location.search).get('data') ?? ''
  if (!Object.hasOwn(states, chosen)) return
  stopKeeping()
  const data = make[chosen as State]()
  const video: Video = {
    id: 'video',
    name: data.posts[0]?.name ?? '',
    width: 1080,
    height: 1920,
    duration: 60,
    instagram: '',
    youtube: '',
  }
  const real = window.fetch
  window.fetch = async (input, init) => {
    const { pathname: path, searchParams } = new URL(
      input instanceof Request ? input.url : String(input),
      location.origin,
    )
    if (!path.startsWith('/api/')) return real(input, init)
    const method =
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    const post = data.posts.find((p) => path === '/api/posts/' + p.id)
    if (path === '/api/auth/get-session')
      return Response.json({ user: data.user, session: { id: 's' } })
    // These answers never come.
    if (
      (chosen === 'slow' && /^\/api\/(accounts|posts|jobs)$/.test(path)) ||
      (chosen === 'numbers' && path.startsWith('/api/analytics/'))
    )
      return new Promise<Response>(() => {})
    if (path === '/api/chat') return answer(data.accounts.accounts, chosen === 'worst')
    if (method === 'GET') {
      if (path === '/api/memories')
        return Response.json({
          ready: true,
          memories: (chosen === 'empty'
            ? []
            : chosen === 'worst'
              ? ['W'.repeat(300), 'نور الهدى', 'x']
              : ['Label videos as made with AI.']
          ).map((text, i): Memory => ({ id: 'm' + i, text, updated: now })),
        })
      if (path === '/api/accounts') return Response.json(data.accounts)
      if (path === '/api/pictures') return Response.json(data.pictures ?? {})
      if (path === '/api/posts') return Response.json(data.posts)
      if (path === '/api/jobs') return Response.json(data.jobs)
      if (path.endsWith('/attempts'))
        return Response.json(
          data.jobs.slice(0, 6).map((j, i) => ({
            at: now - i * 60000,
            version: i + 1,
            status: j.status,
            reason: j.reason,
          })),
        )
      const tool = path.match(/^\/api\/videos\/[^/]+\/([^/]+)\/?(\w*)$/)
      if (tool) {
        const made: Record<string, object> = {
          '': sample.details(tool[1]),
          comments: sample.comments(searchParams.has('held')),
          playlists: { playlists: sample.playlists },
          captions: { captions: sample.captions },
        }
        return Response.json((data.tools ?? made)[tool[2]])
      }
      const [, id, rest = '', one] =
        path.match(/^\/api\/analytics\/([^/]+)(\/\w+)?(?:\/([^/]+))?$/) ?? []
      const asked = data.accounts.accounts.find((a) => a.id === id)
      if (asked) {
        const days = Number(searchParams.get('days'))
        const older = Number(searchParams.get('older')) || undefined
        const kinds: Record<string, () => Answer> = {
          '': () => stats.overview(asked, days),
          '/posts': () => stats.posts(asked, days, older),
          '/latest': () => stats.latest(asked),
          '/audience': () => stats.audience(asked),
          '/stories': () => stats.stories(asked),
          '/days': () => stats.byDay(asked, days),
        }
        const answer = one ? stats.detail(asked, days, one) : kinds[rest]()
        const shaped = data.stats ? data.stats(asked, answer) : answer
        return shaped
          ? Response.json({
              ...shaped,
              at: Date.now(),
              sample: !data.stats || undefined,
            })
          : Response.json(
              {
                code: 'statistics',
                error:
                  'PostDrop isn’t allowed to read this account’s statistics. Reconnect it and allow that too.',
              },
              { status: 409 },
            )
      }
      if (post) return Response.json({ ...post, video, extra: null })
    }
    return Response.json(
      {
        error:
          'You can start up to 20 YouTube posts a day. Choose another day. This is made-up data, so nothing was changed.',
      },
      { status: 409 },
    )
  }
  const bar = document.createElement('nav')
  bar.id = 'data-toggle'
  bar.setAttribute('aria-label', 'Test data')
  // At the end of the page on phones, where the tab bar has the bottom edge.
  const style = document.createElement('style')
  style.textContent = `
    #data-toggle { position: fixed; z-index: 9; bottom: 8px; left: 50%; translate: -50%; display: flex; padding: 2px; border-radius: 99px; background: #d4d4d8; font: 12px system-ui; white-space: nowrap }
    @media (max-width: 740px) {
      #data-toggle { position: static; translate: none; width: max-content; max-width: 100%; margin: 8px auto calc(var(--bar) + 12px); overflow-x: auto }
    }`
  for (const [key, label] of Object.entries(states)) {
    const link = document.createElement('a')
    link.textContent = label
    link.href = '?data=' + key
    link.style.cssText =
      'padding:3px 9px;border-radius:99px;color:#18181b;font-weight:500;' +
      (key === chosen ? 'background:#fff' : '')
    // Keeps the current screen.
    link.onclick = (e) => {
      e.preventDefault()
      location.assign('?data=' + key + location.hash)
    }
    bar.append(link)
  }
  document.body.append(style, bar)
}
