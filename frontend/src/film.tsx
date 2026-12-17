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
    <svg viewBox="0 0 1140 400" className="film" aria-hidden>
      <defs>
        <pattern
          id="screen"
          width="3.5"
          height="3.5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(24)"
        >
          <circle cx="1.75" cy="1.75" r="1.38" fill="#eb5a37" />
        </pattern>
        <linearGradient id="density">
          <stop stopColor="white" stopOpacity=".25" />
          <stop offset=".3" stopColor="white" stopOpacity=".57" />
          <stop offset=".54" stopColor="white" />
          <stop offset=".83" stopColor="white" stopOpacity=".68" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id="fade">
          <rect width="100%" height="100%" fill="url(#density)" />
        </mask>
      </defs>
      <g mask="url(#fade)">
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
