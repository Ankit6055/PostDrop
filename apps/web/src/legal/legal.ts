import { policies, updated } from './policy'

const { VITE_OPERATOR_NAME, VITE_OPERATOR_CONTACT, VITE_OPERATOR_COUNTRY } =
  import.meta.env

// The policies are plain HTML, so their styles are set from around them.
const prose = [
  'leading-[1.7]',
  '[&_a]:inline [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-3',
  '[&_h1]:mb-5',
  '[&_h2]:mt-11 [&_h2]:mb-3 [&_h2]:scroll-mt-6 [&_h2]:text-[1.35rem]',
  '[&_:is(p,ul,ol)+p]:mt-3.5',
  '[&_:is(ul,ol)]:mt-3 [&_:is(ul,ol)]:pl-5.5 [&_:is(ul,ol)]:text-muted',
  '[&_ul]:list-disc [&_ol]:list-decimal [&_li+li]:mt-2',
].join(' ')

export function mountLegal(el: HTMLElement, path: string) {
  const { privacy, terms, notice } = policies({
    name: VITE_OPERATOR_NAME,
    contact: VITE_OPERATOR_CONTACT,
    country: VITE_OPERATOR_COUNTRY,
  })
  const isPrivacy = path === '/privacy'
  document.title =
    (isPrivacy ? 'Privacy policy' : 'Terms of service') + ' • PostDrop'
  el.innerHTML = `
    <div class="mx-auto w-[min(100%-40px,720px)] pt-7 pb-18 wrap-break-word [&_b]:text-ink">
      <header class="bar mb-12">
        <a class="brand" href="/"><img src="/favicon.svg" alt="" width="36" height="36">PostDrop</a>
        <nav class="actions"><a href="/privacy">Privacy</a> <a href="/terms">Terms</a></nav>
      </header>
      ${notice && `<p class="mb-8 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-[14px] border border-line bg-tint px-4.5 py-3.5">${notice}</p>`}
      <article class="${prose}">${isPrivacy ? privacy : terms}</article>
      <p class="mt-11"><small>Last updated ${updated}</small></p>
    </div>`
  if (location.hash)
    document.getElementById(location.hash.slice(1))?.scrollIntoView()
}
