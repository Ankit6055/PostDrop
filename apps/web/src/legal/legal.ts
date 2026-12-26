import './legal.css'
import { policies, updated } from './policy'

const { VITE_OPERATOR_NAME, VITE_OPERATOR_CONTACT, VITE_OPERATOR_COUNTRY } =
  import.meta.env
const { privacy, terms, notice } = policies({
  name: VITE_OPERATOR_NAME,
  contact: VITE_OPERATOR_CONTACT,
  country: VITE_OPERATOR_COUNTRY,
})

export function mountLegal(el: HTMLElement, path: string) {
  const isPrivacy = path === '/privacy'
  document.title =
    (isPrivacy ? 'Privacy policy' : 'Terms of service') + ' • PostDrop'
  el.innerHTML = `
    <div class="legal">
      <header class="bar">
        <a class="brand" href="/"><img src="/favicon.svg" alt="" width="36" height="36">PostDrop</a>
        <nav class="actions"><a href="/privacy">Privacy</a> <a href="/terms">Terms</a></nav>
      </header>
      ${notice && `<p class="notice">${notice}</p>`}
      <article>${isPrivacy ? privacy : terms}</article>
      <p><small>Last updated ${updated}</small></p>
    </div>`
  if (location.hash)
    document.getElementById(location.hash.slice(1))?.scrollIntoView()
}
