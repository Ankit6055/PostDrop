import { X } from '../shared/icons'
import { useId, useRef, useState, type ReactNode } from 'react'
import {
  badPartner,
  hashtags,
  isPartner,
  mentions,
  reelDefaults,
  shortDefaults,
  tagLength,
} from '../../../api/src/publishing/text'
import type { Platform } from '../accounts/accounts'
import type { Reel, Short, Text } from './draft'
import { Choice } from '../shared/choice'
import { field } from '../shared/page'

type Chosen = { label: string; value: string; line: string }
// What was chosen beyond the usual. The review before posting lists each as a
// label and its value, and the summary above the options joins the lines. The
// longest is last, since that summary is cut short.
export function chosenOptions(p: Platform, t: Partial<Text>): Chosen[] {
  const row = (label: string, value: string, line: string) => ({
    label,
    value,
    line,
  })
  if (p === 'youtube') {
    const { tags, ai, paid, partner } = { ...shortDefaults, ...t.short }
    const words = tags.join(', ')
    return [
      ai &&
        row('AI label', 'Altered or synthetic', 'Labeled as altered or synthetic'),
      paid && row('Promotion', 'Labeled as paid', 'Labeled as a paid promotion'),
      paid && !!partner && row('Brand partner', partner, 'Brand partner: ' + partner),
      tags.length > 0 && row('Tags', words, 'Tags: ' + words),
    ].filter((x) => x !== false)
  }
  // Who can see it is always in the review.
  if (p === 'linkedin') return []
  const { trial, feed, collaborators, ai } = t.reel ?? reelDefaults
  const people = collaborators.map((x) => '@' + x).join(', ')
  const manual = 'Trial Reel, until you share it with everyone'
  const auto = 'Trial Reel, shared with everyone if it does well'
  return [
    trial === 'manual' && row('Audience', manual, manual),
    trial === 'auto' && row('Audience', auto, auto),
    !trial && !feed && row('Shown in', 'Reels tab only', 'Only in the Reels tab'),
    ai && row('AI label', 'Made with AI', 'Labeled as made with AI'),
    !trial &&
      collaborators.length > 0 &&
      row('Collaborators', people, 'With ' + people),
  ].filter((x) => x !== false)
}

export function CaptionCount({ text }: { text: string }) {
  if (!text) return null
  const parts = [
    { n: text.length, of: 2200, name: 'characters' },
    { n: hashtags(text), of: 30, name: 'hashtags' },
    { n: mentions(text), of: 20, name: 'mentions' },
  ]
  return (
    <small className="flex flex-wrap gap-x-3.5 font-[420] tabular-nums">
      {parts
        // The rest only matter once they're used.
        .filter((x) => x.n)
        .map((x) => (
          <span key={x.name} className={x.n > x.of ? 'error' : undefined}>
            {x.n.toLocaleString()} of {x.of.toLocaleString()} {x.name}
          </span>
        ))}
    </small>
  )
}

// Fields stop taking text at their limit, so this says when it's near.
export const Room = ({ text, of }: { text: string; of: number }) =>
  text.length >= of * 0.8 && (
    <small className="font-[420] tabular-nums">
      {text.length.toLocaleString()} of {of.toLocaleString()} characters
    </small>
  )

const separator = /[,\n]/
// Several short words, each added with Enter or a comma.
function Words({
  label,
  hint,
  values,
  most,
  disabled,
  clean,
  refuse,
  change,
}: {
  label: string
  hint: string
  values: string[]
  most: number
  disabled?: boolean
  clean: (word: string) => string
  // Why a word can't join the others, if it can't.
  refuse: (word: string, others: string[]) => string
  change: (next: string[]) => void
}) {
  const id = useId()
  const [text, type] = useState('')
  const [problem, say] = useState('')
  function add(entry: string) {
    const next = [...values]
    const left: string[] = []
    let why = ''
    for (const word of entry.split(separator).map(clean)) {
      if (!word || next.includes(word)) continue
      const reason =
        next.length >= most ? `You can add up to ${most}.` : refuse(word, next)
      if (reason) left.push(word)
      else next.push(word)
      why ||= reason
    }
    if (next.length > values.length) change(next)
    // Whatever wasn't added stays in the field to be corrected.
    type(left.join(', '))
    say(why)
  }
  // With the values of that moment, whenever it gets called.
  const finish = useRef(() => {})
  finish.current = () => add(text)
  return (
    <div className={field}>
      <label htmlFor={id}>{label}</label>
      <div className={
          'word-list flex min-h-9 flex-wrap gap-1.25 rounded-control border border-line bg-control p-1 focus-within:border-focus ' +
          (disabled ? 'opacity-60' : '')
        }>
        {values.map((word) => (
          <span
            key={word}
            className="inline-flex max-w-full items-center rounded-[7px] bg-soft pl-2.25 text-caption"
          >
            <bdi className="min-w-0">{word}</bdi>
            <button
              type="button"
              className="size-6.5 flex-none rounded-[7px] text-muted hover:enabled:text-ink max-md:size-8.5 pointer-coarse:size-8.5"
              aria-label={'Remove ' + word}
              disabled={disabled}
              onClick={(e) => {
                // This button is about to go, so the focus moves to the next.
                const next = e.currentTarget.parentElement!
                  .nextElementSibling as HTMLElement
                ;(next.querySelector('button') ?? next).focus()
                change(values.filter((x) => x !== word))
              }}
            >
              <X className="size-3.25" />
            </button>
          </span>
        ))}
        <input
          id={id}
          className="min-h-6.5 w-auto min-w-0 flex-[1_1_110px] border-0 bg-transparent px-1.75 py-0 max-md:min-h-8.5"
          value={text}
          disabled={disabled}
          autoCapitalize="none"
          autoComplete="off"
          aria-describedby={id + 'hint'}
          aria-invalid={!!problem}
          onChange={(e) => {
            const { value } = e.target
            // Only a new comma adds words, so that correcting what is left of
            // them doesn't.
            if (value.split(separator).length > text.split(separator).length)
              return add(value)
            type(value)
            say('')
          }}
          onKeyDown={(e) => {
            // Enter also picks a word while writing Japanese or Chinese.
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              add(text)
            }
            if (e.key === 'Backspace' && !text && values.length)
              change(values.slice(0, -1))
          }}
          onBlur={(e) => {
            const field = e.currentTarget
            // Adding it moves what's below, so a click there has to land first.
            // Anything locked doesn't tell when it's let go.
            if (
              !document.querySelector(':active') ||
              document.querySelector(':disabled:active')
            )
              return add(text)
            const done = new AbortController()
            const release = () => {
              done.abort()
              if (field.isConnected) finish.current()
            }
            // One that turns into a drag ends without a mouseup.
            for (const end of ['mouseup', 'dragend'])
              addEventListener(end, release, { signal: done.signal })
          }}
        />
      </div>
      <small
        id={id + 'hint'}
        className={'font-[420] ' + (problem ? 'error' : '')}
      >
        {problem || hint}
      </small>
    </div>
  )
}

const tick =
  'check items-start has-disabled:opacity-60 max-md:min-h-8.5 [&>input]:mt-0.5'
function More({
  chosen,
  children,
}: {
  chosen: string[]
  children: ReactNode
}) {
  return (
    <details className="group rounded-control border border-line">
      <summary className="flex min-h-9.5 flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded-control px-3 py-1.75 font-[520] select-none before:mr-0.75 before:ml-px before:size-1.5 before:flex-none before:-rotate-45 before:border-r-[1.5px] before:border-b-[1.5px] before:border-muted group-open:before:rotate-45 hover:bg-soft">
        More options
        {chosen.length > 0 && (
          // Fifty tags would push the field with the same tags away.
          <small className="line-clamp-2 min-w-0 font-[420]">
            {chosen.join(' · ')}
          </small>
        )}
      </summary>
      <div className="grid grid-cols-1 gap-3.5 px-3 pt-2 pb-3.5">{children}</div>
    </details>
  )
}

type Props = { value: Partial<Text>; edit: (next: Partial<Text>) => void }
export function ReelOptions({ value, edit }: Props) {
  const reel = value.reel ?? reelDefaults
  const set = (next: Partial<Reel>) => edit({ reel: { ...reel, ...next } })
  const trial = !!reel.trial
  return (
    <More chosen={chosenOptions('instagram', value).map((x) => x.line)}>
      <Choice
        titled
        label="Who sees it first"
        groups={[
          {
            options: [
              { value: '', label: 'Everyone' },
              { value: 'manual', label: 'People who don’t follow you' },
              {
                value: 'auto',
                label:
                  'People who don’t follow you, then everyone if it does well',
              },
            ],
          },
        ]}
        value={reel.trial}
        choose={(trial) => set({ trial: trial as Reel['trial'] })}
      />
      {trial && (
        <small className="font-[420]">
          This is a trial Reel. Instagram doesn’t offer them to every account,
          and they can’t have collaborators.{' '}
          {reel.trial === 'manual' &&
            'You share it with everyone in the Instagram app.'}
        </small>
      )}
      <Words
        label="Collaborators"
        hint="Up to 3 usernames. Each one gets an invitation from Instagram."
        values={reel.collaborators}
        most={3}
        disabled={trial}
        clean={(x) => x.trim().replace(/^@/, '').toLowerCase()}
        refuse={(x) =>
          /^[a-z0-9._]{1,30}$/.test(x) ? '' : 'That isn’t an Instagram username.'
        }
        change={(collaborators) => set({ collaborators })}
      />
      <label className={tick}>
        <input
          type="checkbox"
          checked={reel.feed || trial}
          disabled={trial}
          onChange={(e) => set({ feed: e.target.checked })}
        />
        Also show it in the feed, not only in the Reels tab
      </label>
      <label className={tick}>
        <input
          type="checkbox"
          checked={reel.ai}
          onChange={(e) => set({ ai: e.target.checked })}
        />
        Label it as made with AI
      </label>
    </More>
  )
}
export function Tags({
  values,
  change,
}: {
  values: string[]
  change: (tags: string[]) => void
}) {
  const length = tagLength(values)
  return (
    <Words
      label="Tags"
      hint={
        length
          ? `${length} of 500 characters`
          : 'Words people may search for. Separate them with commas.'
      }
      values={values}
      most={100}
      clean={(x) => x.trim().replace(/^#/, '').replace(/\s+/g, ' ')}
      refuse={(x, others) =>
        x.length > 100
          ? 'A tag can have up to 100 characters.'
          : /[<>]/.test(x)
            ? 'Tags can’t have < or >.'
            : tagLength([...others, x]) > 500
              ? 'All tags together can have up to 500 characters.'
              : ''
      }
      change={change}
    />
  )
}
export function ShortOptions({ value, edit }: Props) {
  const short = { ...shortDefaults, ...value.short }
  const set = (next: Partial<Short>) => edit({ short: { ...short, ...next } })
  return (
    <More chosen={chosenOptions('youtube', value).map((x) => x.line)}>
      <Tags values={short.tags} change={(tags) => set({ tags })} />
      <label className={tick}>
        <input
          type="checkbox"
          checked={short.ai}
          onChange={(e) => set({ ai: e.target.checked })}
        />
        It has realistic scenes that were altered or made with AI
      </label>
      <label className={tick}>
        <input
          type="checkbox"
          checked={short.paid}
          // Without a promotion, there's no partner to name.
          onChange={(e) =>
            set({ paid: e.target.checked, ...(!e.target.checked && { partner: '' }) })
          }
        />
        It has a paid promotion, such as a sponsor or a free product
      </label>
      {short.paid && (
        <label className={field}>
          Brand partner’s channel (optional)
          <input
            value={short.partner}
            maxLength={60}
            placeholder="@brand"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => set({ partner: e.target.value.trim() })}
          />
          <small
            className={
              'font-[420] ' +
              (short.partner && !isPartner(short.partner) ? 'error' : '')
            }
          >
            {short.partner && !isPartner(short.partner)
              ? badPartner
              : 'YouTube lets this brand see how the video does.'}
          </small>
        </label>
      )}
    </More>
  )
}
