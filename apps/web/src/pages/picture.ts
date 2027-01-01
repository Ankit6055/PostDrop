// A screenshot from public/changelog, which follows the reader's theme and
// screen: light in light mode, and of the phone layout on a phone, where the
// wide one would be too small to read. Only the one that fits is loaded. They
// show made-up accounts, never real ones.
export const picture = (name: string, alt: string) =>
  `<figure>${['light', 'dark']
    .map(
      (theme) => `
<picture class="${theme === 'dark' ? 'hidden dark:block' : 'dark:hidden'}">
<source media="(max-width: 560px)" srcset="/changelog/${name}-${theme}-phone.webp" width="780" height="1280">
<img src="/changelog/${name}-${theme}.webp" alt="${alt}" width="1800" height="1125" loading="lazy">
</picture>`,
    )
    .join('')}</figure>`
