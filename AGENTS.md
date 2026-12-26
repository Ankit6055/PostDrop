# Agent notes

## Styling

- PostDrop uses Tailwind CSS 4. Its theme, element defaults and the few shared
  classes (`primary`, `secondary`, `card` and so on) are in
  `apps/web/src/style.css`. Style everything else with utilities.
- One spacing step is 4px, not 0.25rem, so layouts hold when text is enlarged.
- Colors come from variables that both palettes set, such as `bg-surface` and
  `text-muted`. A theme may only change colors, never sizes.
- Some class names have no styles. The browser tests find elements by them.

## ui-sdk

- Before using ui-sdk, follow the ui-sdk skill if it's installed, and read
  `node_modules/@ui-sdk/react/docs/llms.txt`.
- To build a new component, also search
  `node_modules/@ui-sdk/react/docs/core.md` by heading, and read `rendering.md`
  next to it.
