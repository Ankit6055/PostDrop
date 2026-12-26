// Project each frame along a curved centerline. The two edges of the film
// exchange places as it twists, bringing the reverse side into view.
function edge(t: number, side: number) {
  const x = 1180 * t - 35
  const y = 197 + 86 * Math.sin(6.7 * t - 0.43) - 64 * Math.sin(3 * t) + 96 * t
  const w = 48 * Math.cos(5.1 * t - 0.08) * (1 - 0.42 * t)
  return [x + side * w * (0.55 * Math.sin(6.7 * t - 2) - 0.07), y + side * w]
    .map((n) => n.toFixed(2))
    .join(',')
}
function strip(a: number, b: number, top: number, bottom: number) {
  const t = (a + b) / 2
  return (
    'M' +
    edge(a, top) +
    ' L' +
    edge(t, top) +
    ' ' +
    edge(b, top) +
    ' ' +
    edge(b, bottom) +
    ' ' +
    edge(t, bottom) +
    ' ' +
    edge(a, bottom) +
    'Z'
  )
}
export function Film() {
  const count = 15
  return (
    <svg viewBox="0 0 1140 400" 
      className="film absolute top-1/2 left-[29%] h-auto w-[53%] -scale-y-100 [mask-image:linear-gradient(to_right,black_78%,transparent_100%)] compact:top-[5%] compact:-left-[22%] compact:w-[150%] compact:scale-none compact:opacity-45"
      aria-hidden>
      <defs>
        {/* Separate the orange ink from the white stock in the camera print. */}
        <filter id="night-print" colorInterpolationFilters="sRGB">
          <feColorMatrix
            values="
              1.91  0    0    0    -.88
               .96 .24   0    0    -.455
               .69 .29   0    0    -.33
               0    0   -1.18 1.15  0"
          />
        </filter>
        {/* The same cut-out in burnt orange, for light paper. */}
        <filter id="light-print" colorInterpolationFilters="sRGB">
          <feColorMatrix
            values="
              .95 0    0    0    -.1
              .35 .45  0    0    -.17
              .1  .45  0    0    -.09
              0   0   -1.18 1.15  0"
          />
        </filter>
        <pattern
          id="screen"
          width="3.5"
          height="3.5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(24)"
        >
          <circle cx="1.75" cy="1.75" r="1.38" fill="var(--action)" />
        </pattern>
        {/* Map the slate's charcoal and coral inks to cream and burnt orange. */}
        <filter id="day-print" colorInterpolationFilters="sRGB">
          <feColorMatrix
            values="
              -.21 0 0 0 1.02
              -.85 0 0 0 1.05
              -.99 0 0 0 1.04
               0 0 0 1 0"
          />
        </filter>
      </defs>
      <g className="stroke-action stroke-[1.4] dark:stroke-[#ff8359]">
        {Array.from({ length: count }, (_, i) => (
          <path
            key={i}
            fillRule="evenodd"
            fill="url(#screen)"
            d={[
              strip(i / count, (i + 1) / count, -1, 1),
              strip((i + 0.04) / count, (i + 0.96) / count, -0.66, 0.66),
              ...[-1, 1].flatMap((side) =>
                Array.from({ length: 6 }, (_, j) =>
                  strip(
                    (i + (j + 0.18) / 6) / count,
                    (i + (j + 0.78) / 6) / count,
                    side * 0.75,
                    side * 0.91,
                  ),
                ),
              ),
            ].join(' ')}
          />
        ))}
      </g>
    </svg>
  )
}
