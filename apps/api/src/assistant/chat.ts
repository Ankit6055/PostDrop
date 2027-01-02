import { createOpenAI, type OpenAILanguageModelResponsesOptions } from '@ai-sdk/openai'
import {
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  tool,
  toUIMessageStream,
} from 'ai'
import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { and, eq } from 'drizzle-orm'
import { mode, opened } from '../accounts/accounts'
import { createDb } from '../db'
import { connections } from '../db/schema'
import type { AppEnv } from '../index'
import { asset, verdict } from '../media/media'
import type { Facts } from '../media/video'
import { check, input, report } from '../shared'
import { forget, longest, memoriesOf, remember, rewrite } from './memories'
import { leftOut, plan, proposal, samePlan, settlePlan, type Plan } from './plan'
import { clock, describe, instructions } from './prompt'

type Env = CloudflareBindings
// The cheapest model that got the planning right. OPENAI_MODEL picks another.
const usual = 'gpt-6-luna'
// Messages a day, for one creator and for everyone together, since PostDrop pays.
export const daily = 100
export const total = 5000
const day = 86400000
// How often the model is asked for one answer, at most.
const steps = 4

const body = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().min(1).max(4000),
      }),
    )
    .min(1)
    .max(20)
    .refine((list) => list.at(-1)?.role === 'user'),
  zone: z.string().max(64),
  // The accounts to choose from, and those picked for a post that names none.
  accounts: z.array(z.uuid()).max(100),
  usual: z.array(z.uuid()).max(100),
  // Without an ID while it's still being uploaded.
  video: z.object({ id: z.uuid().optional(), name: z.string().max(255) }).nullable(),
  plan: plan.nullable(),
  scheduled: z.boolean(),
})

async function take(e: Env, owner: string) {
  const now = Date.now(),
    today = new Date(now).toISOString().slice(0, 10)
  const [, taken] = await e.DB.batch([
    e.DB.prepare('DELETE FROM assistant_days WHERE day<?').bind(
      new Date(now - 7 * day).toISOString().slice(0, 10),
    ),
    e.DB.prepare(
      `INSERT INTO assistant_days(day,owner,used) SELECT ?1,?2,1
 WHERE coalesce((SELECT sum(used) FROM assistant_days WHERE day=?1),0)<?3
 ON CONFLICT(day,owner) DO UPDATE SET used=used+1 WHERE used<?4`,
    ).bind(today, owner, total, daily),
  ])
  if (taken.meta.changes) return
  const used = await e.DB.prepare(
    'SELECT used FROM assistant_days WHERE day=? AND owner=?',
  )
    .bind(today, owner)
    .first<number>('used')
  check(
    (used ?? 0) < daily,
    `You’ve sent ${daily} messages today. You can go on after midnight UTC, or use Create now.`,
    429,
  )
  check(
    false,
    'The assistant has reached its limit for today, for all creators together. Use Create until midnight UTC.',
    429,
  )
}

async function video(e: Env, owner: string, v: z.infer<typeof body>['video']) {
  if (!v) return { text: 'none yet', problems: null }
  if (!v.id) return { text: JSON.stringify(v.name) + ', still uploading', problems: null }
  const a = await asset(e, owner, v.id)
  check(a.status === 'ready', 'Finish uploading first')
  const problems = await verdict(e, a)
  const facts: Facts | null = JSON.parse(a.info ?? 'null')
  const text = [
    JSON.stringify(a.name),
    facts && `${Math.round(facts.duration)} seconds`,
    problems?.instagram && `can’t go to Instagram (${problems.instagram})`,
    problems?.youtube && `can’t go to YouTube (${problems.youtube})`,
  ]
    .filter(Boolean)
    .join(', ')
  return { text, problems }
}

function toolsFor(
  e: Env,
  owner: string,
  now: string,
  accounts: Parameters<typeof settlePlan>[1],
  saved: Map<string, { id: string; text: string; updated: number }>,
  said: string[],
  lately: string | undefined,
  barred: Map<string, string>,
  current: Plan | null,
) {
  // Saved by this message, and already true for its plan.
  const fresh = new Map<string, { text: string }>()
  const saves: Promise<unknown>[] = []
  const doubted = new Set<string>()
  return {
    plan_post: tool({
      description: 'Shows the creator a plan to review. Publishes nothing.',
      inputSchema: proposal,
      execute: async (asked, { messages }) => {
        // One answer can ask for both at once.
        await Promise.allSettled(saves)
        // Without the answer that is being given now.
        const given = messages.slice(messages.findLastIndex((m) => m.role === 'user'))
        const final = given.filter((m) => m.role === 'assistant').length >= steps - 1
        const known = new Map<string, { text: string }>([...saved, ...fresh])
        const plan = settlePlan(asked, accounts, now, { said: said.join(' | '), last: said.at(-1) ?? '', lately, saved: known, asked: doubted, barred: [...barred.keys()], final }, current)
        check(
          !current || asked.note.trim() || !samePlan(plan, current),
          'This plan changes nothing. Make the change the creator asked for. If there is nothing to change, say so in text.',
        )
        const left = current ? '' : leftOut(asked, plan, accounts, known, barred)
        return { plan, note: [asked.note.trim(), left].filter(Boolean).join(' ') }
      },
    }),
    save_memory: tool({
      description: 'Saves one lasting preference, or replaces one. Call it once for each.',
      inputSchema: z.object({
        text: z.string().describe(`At most ${longest} characters`),
        replaces: z.string().nullable().describe('From Memories, as in m1'),
      }),
      execute: async ({ text, replaces }) => {
        const short = text.trim()
        check(short && short.length <= longest, 'Write something shorter.')
        const old = replaces ? saved.get(replaces) : undefined
        check(!replaces || old, `There is no memory ${replaces}.`)
        const saving = old
          ? rewrite(e, owner, old.id, short).then(() => old.id)
          : remember(e, owner, short)
        saves.push(saving)
        const id = await saving
        fresh.set(replaces ?? short, { text: short })
        return { id, text: short }
      },
    }),
    forget_memory: tool({
      description: 'Deletes a saved preference.',
      inputSchema: z.object({
        id: z.string().describe('From Memories, as in m1'),
        rest: z
          .string()
          .nullable()
          .describe('What else this memory says, which stays. Null if it only says what to forget.'),
      }),
      execute: async ({ id, rest }) => {
        const old = saved.get(id)
        check(old, `There is no memory ${id}.`)
        const left = rest?.trim().slice(0, longest)
        if (left) await rewrite(e, owner, old.id, left, old.updated)
        else await forget(e, owner, old.id)
        return { id: old.id }
      },
    }),
  }
}

export function chatRoutes(app: Hono<AppEnv>) {
  app.post('/api/chat', async (c) => {
    const asked = await input(c, body)
    const e = c.env,
      owner = c.var.user.id,
      { zone } = asked
    check(
      e.OPENAI_API_KEY,
      'The assistant isn’t available yet. You can post from Create.',
      503,
    )
    let now = ''
    try {
      now = clock(zone)
    } catch {
      check(false, 'Your browser’s time zone isn’t known here. Use Create instead.')
    }
    const [connected, saved, footage] = await Promise.all([
      createDb(e.DB)
        .select({
          id: connections.id,
          provider: connections.provider,
          label: connections.label,
        })
        .from(connections)
        .where(and(eq(connections.owner, owner), eq(connections.mode, mode(e))))
        .orderBy(connections.provider, connections.label, connections.id),
      memoriesOf(e, owner),
      video(e, owner, asked.video),
    ])
    const accounts = connected
      .filter((a) => asked.accounts.includes(a.id))
      .map((a, i) => ({
        ...a,
        ref: 'a' + (i + 1),
        usual: asked.usual.includes(a.id),
      }))
    const memories = saved.map((m, i) => ({ ...m, ref: 'm' + (i + 1) }))
    await take(e, owner)
    const shown = asked.plan && {
      ...asked.plan,
      destinations: asked.plan.destinations.flatMap(({ account, at }) => {
        const ref = accounts.find((a) => a.id === account)?.ref
        return ref ? [{ account: ref, at }] : []
      }),
    }
    const closed = ['instagram', 'youtube'].filter((p) => !opened(e, p))
    const barred = new Map<string, string>()
    for (const p of ['instagram', 'youtube'] as const) {
      const why = closed.includes(p) ? 'It isn’t open for posting yet' : footage.problems?.[p]
      if (why) barred.set(p, why)
    }
    const context = describe({
      now,
      zone,
      accounts,
      closed,
      video: footage.text,
      memories,
      plan: shown,
      scheduled: asked.scheduled,
    })
    const last = asked.messages.at(-1)!
    // How the page writes an answer that was a plan.
    const planned = asked.messages.findLastIndex((m) => m.text.includes('(Showed a plan.)'))
    const openai = createOpenAI({ apiKey: e.OPENAI_API_KEY })
    const result = streamText({
      model: openai(e.OPENAI_MODEL || usual),
      instructions,
      messages: [
        ...asked.messages.slice(0, -1).map((m) => ({ role: m.role, content: m.text })),
        { role: 'user', content: `${context}\n\nThe creator says:\n${last.text}` },
      ],
      tools: toolsFor(
        e,
        owner,
        now,
        new Map(accounts.map((a) => [a.ref, a])),
        new Map(memories.map((m) => [m.ref, m])),
        asked.messages.flatMap((m) => (m.role === 'user' ? m.text : [])),
        planned < 0 ? undefined : asked.messages.slice(planned + 1).map((m) => m.text).join(' | '),
        barred,
        asked.plan,
      ),
      // A plan that was accepted says everything, so no more is paid for.
      stopWhen: [
        isStepCount(steps),
        ({ steps: done }) =>
          !!done.at(-1)?.toolResults.some((r) => r.toolName === 'plan_post'),
      ],
      maxOutputTokens: 4000,
      maxRetries: 1,
      abortSignal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(90000)]),
      providerOptions: {
        openai: {
          reasoningEffort: 'low',
          // OpenAI keeps no copy to look up later.
          store: false,
          promptCacheKey: 'postdrop-assistant',
        } satisfies OpenAILanguageModelResponsesOptions,
      },
      onError: ({ error }) => report('assistant', error),
    })
    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream: result.stream,
        sendReasoning: false,
        // Also what the page gets for a tool that refused. It shows that only for a
        // preference that wasn't saved.
        onError: (error) =>
          error instanceof HTTPException
            ? error.message
            : 'The assistant didn’t answer. Try again in a moment.',
      }),
    })
  })
}
