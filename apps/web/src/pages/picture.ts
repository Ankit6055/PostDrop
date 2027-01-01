// A screenshot in both palettes, from public/changelog. Only the one that fits
// is loaded. They show made-up accounts, never real ones.
export const picture = (name: string, alt: string) =>
  `<figure>${['light', 'dark']
    .map(
      (theme) =>
        `<img class="${theme === 'dark' ? 'hidden dark:block' : 'dark:hidden'}" src="/changelog/${name}-${theme}.webp" alt="${alt}" width="1800" height="1125" loading="lazy">`,
    )
    .join('')}</figure>`
