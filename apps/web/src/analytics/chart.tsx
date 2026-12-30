import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'

const height = 230
const pad = { top: 14, right: 14, bottom: 26, left: 46 }

// Round steps up to just past the highest value.
export function ticks(max: number) {
  if (!(max > 0)) return [0, 1]
  const rough = max / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = Math.max(
    1,
    [1, 2, 5, 10].map((x) => x * power).find((x) => x >= rough)!,
  )
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}
// Days without a number leave a gap, rather than dropping to zero.
export function runs(values: (number | null)[]) {
  const list: [number, number][][] = []
  let run: [number, number][] | undefined
  values.forEach((v, i) => {
    if (v === null) run = undefined
    else if (run) run.push([i, v])
    else list.push((run = [[i, v]]))
  })
  return list
}
const line = (points: number[][]) =>
  points.map((p, i) => (i ? 'L' : 'M') + p.map((n) => n.toFixed(1))).join('')

// The shape of a period, for a row that already names its numbers.
export function Spark({ values }: { values: (number | null)[] }) {
  const max = Math.max(1, ...values.map((v) => v ?? 0))
  const at = ([i, v]: [number, number]) => [
    2 + (96 * i) / Math.max(1, values.length - 1),
    26 - (24 * v) / max,
  ]
  return (
    <svg
      className="h-7 w-full fill-none stroke-action stroke-[1.5] max-lg:hidden"
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      aria-hidden
    >
      {runs(values).map((run) => (
        <path
          key={run[0][0]}
          className="[vector-effect:non-scaling-stroke]"
          d={line(run.map(at))}
        />
      ))}
    </svg>
  )
}

// About how wide it is on an axis. Chinese, Japanese and Korean take more.
const textWidth = (text: string) =>
  text.length * (/[\u2e80-\uffef]/.test(text) ? 11 : 6.5)
export type Mark = { day: string; title: string }
// One value a day. Every number is also in the table next to it.
export function Chart({
  label,
  days,
  values,
  marks,
  unit = 1,
  show,
  short,
  name,
  told = name,
  by = 'day',
  places,
}: {
  label: string
  days: string[]
  values: (number | null)[]
  // Posts, shown on the day they went out.
  marks: Mark[]
  // What the axis counts in, such as 60 for hours when the values are minutes.
  unit?: number
  show: (n: number) => string
  short: (n: number) => string
  name: (day: string) => string
  // The same for the one pointed at, where there's room to say more.
  told?: (day: string) => string
  // What one step is called, if it isn't a day.
  by?: string
  // How far along each step is, from 0 to 1, when they aren't equally far apart.
  places?: number[]
}) {
  const box = useRef<HTMLDivElement>(null)
  const boxLeft = useRef(0)
  const [width, setWidth] = useState(0)
  const [picked, pick] = useState<number>()
  useLayoutEffect(() => {
    const el = box.current!
    const watch = new ResizeObserver(([e]) => {
      setWidth(e.contentRect.width)
      boxLeft.current = el.getBoundingClientRect().left
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const last = days.length - 1
  // A shorter period may have fewer days than the one pointed at.
  const i = picked === undefined || picked > last ? undefined : picked
  const marksByDay = useMemo(() => {
    const map = new Map<string, Mark[]>()
    for (const m of marks) {
      let list = map.get(m.day)
      if (!list) map.set(m.day, (list = []))
      list.push(m)
    }
    return map
  }, [marks])
  const plot = useMemo(() => {
    let most = 0
    for (const v of values) if (v !== null && v > most) most = v
    const steps = ticks(most / unit).map((v) => v * unit)
    const top = steps.at(-1)!
    // Millions are written out in some languages, as in "15 Mio. h".
    let longest = 0
    for (const v of steps) {
      const len = short(v).length
      if (len > longest) longest = len
    }
    const left = Math.max(pad.left, 14 + 7 * longest)
    const wide = Math.max(1, width - left - pad.right)
    const tall = height - pad.top - pad.bottom
    const place = (idx: number) => places?.[idx] ?? idx / Math.max(1, last)
    const x = (idx: number) => left + wide * place(idx)
    const y = (v: number) => pad.top + tall * (1 - v / top)
    const at = ([idx, v]: [number, number]) => [x(idx), y(v)]
    // As many dates as fit, always with the last one.
    const every = Math.max(1, Math.ceil(days.length / Math.floor(wide / 76 || 1)))
    const named = new Set<number>()
    let next = -1
    // Where a date begins and ends. The outer two stay inside.
    const anchor = (n: number) => (n === last ? 'end' : n ? 'middle' : 'start')
    const labelCache = new Map<number, string>()
    const labelAt = (n: number) => {
      let s = labelCache.get(n)
      if (s === undefined) {
        s = name(days[n])
        labelCache.set(n, s)
      }
      return s
    }
    const spot = (n: number) => {
      const size = textWidth(labelAt(n))
      const from = x(n) - { start: 0, middle: size / 2, end: size }[anchor(n)]
      return [from, from + size]
    }
    for (let n = last; n >= 0; n--) {
      // Several steps can fall on one date, which is named where it begins.
      const fits =
        next < 0 ||
        (spot(n)[1] + 12 <= spot(next)[0] &&
          labelAt(n) !== labelAt(next) &&
          (!n || labelAt(n) !== labelAt(n - 1)))
      if (places ? fits : (last - n) % every === 0) {
        named.add(n)
        next = n
      }
    }
    const segs = runs(values).map((run) => {
      if (run.length > 1) {
        const path = line(run.map(at))
        return {
          key: run[0][0],
          area: path + `L${x(run.at(-1)![0])},${y(0)}L${x(run[0][0])},${y(0)}Z`,
          stroke: path,
        }
      }
      return { key: run[0][0], cx: x(run[0][0]), cy: y(run[0][1]) }
    })
    return {
      x,
      y,
      staticSvg: (
        <>
          {steps.map((v) => (
            <g key={v}>
              <line
                className="stroke-line"
                x1={left}
                x2={width - pad.right}
                y1={y(v)}
                y2={y(v)}
              />
              <text x={left - 8} y={y(v)} dy="0.32em" textAnchor="end">
                {short(v)}
              </text>
            </g>
          ))}
          {days.map(
            (day, n) =>
              named.has(n) && (
                <text
                  key={day}
                  x={x(n)}
                  y={height - 6}
                  textAnchor={anchor(n)}
                >
                  {labelAt(n)}
                </text>
              ),
          )}
          {segs.map((seg) => (
            <g key={seg.key}>
              {'stroke' in seg ? (
                <>
                  <path
                    className="fill-[color-mix(in_srgb,var(--action)_10%,transparent)]"
                    d={seg.area}
                  />
                  <path
                    className="fill-none stroke-action stroke-2 [stroke-linecap:round] [stroke-linejoin:round]"
                    d={seg.stroke}
                  />
                </>
              ) : (
                // Between two days without numbers, a line has no length.
                <circle
                  className="fill-action stroke-surface stroke-2"
                  cx={seg.cx}
                  cy={seg.cy}
                  r="3"
                />
              )}
            </g>
          ))}
          {days.map(
            (day, n) =>
              marksByDay.has(day) && (
                <circle
                  key={day}
                  className="fill-surface stroke-muted stroke-2"
                  cx={x(n)}
                  cy={y(0)}
                  r="4"
                />
              ),
          )}
        </>
      ),
    }
  }, [days, values, marksByDay, unit, width, last, places, short, name])
  const { x, y, staticSvg } = plot
  const pickedMarks = i !== undefined ? (marksByDay.get(days[i]) ?? []) : []
  function move(e: KeyboardEvent) {
    const next = {
      ArrowLeft: Math.max(0, (i ?? last + 1) - 1),
      ArrowRight: Math.min(last, (i ?? -1) + 1),
      Home: 0,
      End: last,
    }[e.key]
    if (e.key === 'Escape') pick(undefined)
    if (next === undefined) return
    e.preventDefault()
    pick(next)
  }
  function point(e: PointerEvent) {
    if (e.type === 'pointerdown')
      boxLeft.current = e.currentTarget.getBoundingClientRect().left
    const at = e.clientX - boxLeft.current
    let near = 0
    for (let n = 1; n <= last; n++)
      if (Math.abs(x(n) - at) < Math.abs(x(near) - at)) near = n
    pick(near)
  }
  return (
    // The arrow keys move through its days, which its name explains.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={box}
      className="chart relative min-w-0 touch-pan-y rounded-md"
      style={{ height }}
      tabIndex={0}
      role="group"
      aria-label={`${label} by ${by}. Use the arrow keys to read each ${by}.`}
      onKeyDown={move}
      onBlur={() => pick(undefined)}
      onPointerEnter={(e) => {
        boxLeft.current = e.currentTarget.getBoundingClientRect().left
      }}
      onPointerDown={point}
      onPointerMove={point}
      // A finger leaves as it lifts, which is when there's time to read.
      onPointerLeave={(e) => e.pointerType === 'touch' || pick(undefined)}
    >
      {width > 0 && (
        <svg
          // The width is set from the box, which must not grow with it.
          className="absolute block [&_text]:fill-muted [&_text]:text-[11px] [&_text]:tabular-nums"
          width={width}
          height={height}
          aria-hidden
        >
          {staticSvg}
          {i !== undefined && (
            <>
              <line
                className="stroke-muted"
                x1={x(i)}
                x2={x(i)}
                y1={pad.top}
                y2={y(0)}
              />
              {values[i] !== null && (
                <circle className="fill-action stroke-surface stroke-2" cx={x(i)} cy={y(values[i])} r="4.5" />
              )}
            </>
          )}
        </svg>
      )}
      <div
        className="tip pointer-events-none absolute top-0 z-1 grid w-max max-w-46 gap-px rounded-[9px] bg-control px-2.75 py-1.75 text-caption shadow-float"
        aria-live="polite"
        hidden={i === undefined}
        style={
          i === undefined
            ? undefined
            : // Beside the day, on the side with more room.
              {
                [x(i) < width / 2 ? 'left' : 'right']:
                  Math.min(x(i), width - x(i)) + 12,
                maxWidth: Math.min(184, Math.max(x(i), width - x(i)) - 12),
              }
        }
      >
        {i !== undefined && (
          <>
            <small>{told(days[i])}</small>
            <b>{values[i] === null ? 'No data' : show(values[i])}</b>
            {pickedMarks.slice(0, 2).map((m, n) => (
              <span key={n} className="truncate text-muted" dir="auto">
                {m.title}
              </span>
            ))}
            {pickedMarks.length > 2 && (
              <small>and {pickedMarks.length - 2} more posts</small>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export type Bar = { key: string; label: string; value: number; text: string }
// Every bar carries its number, so there's nothing to look up.
export function Bars({ rows, whole }: { rows: Bar[]; whole?: boolean }) {
  // Parts of a whole fill their share of it. Others compare with the highest.
  const max = whole
    ? rows.reduce((sum, r) => sum + r.value, 0)
    : Math.max(0, ...rows.map((r) => r.value))
  return (
    <ul className="grid gap-2.75">
      {rows.map((r) => (
        <li
          key={r.key}
          className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.25"
        >
          <span>{r.label}</span>
          <b className="tabular-nums">{r.text}</b>
          <i className="col-span-full h-1.5 rounded-[3px] bg-soft">
            <i
              className="block h-full min-w-0.5 rounded-r-[3px] bg-action"
              style={{ width: max ? `${(100 * r.value) / max}%` : 0 }} />
          </i>
        </li>
      ))}
    </ul>
  )
}
