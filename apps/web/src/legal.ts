import './legal.css'

// Fill these in before publishing. Until all are set, production builds neither
// link to nor serve the policy pages.
const operator = '' // Legal name of the person or company running PostDrop
const contact = '' // Public email for privacy and deletion requests
const country = '' // Country whose law governs the terms
const updated = '23 December 2026'

export const legalReady = !!(operator && contact && country)
export const showLegal = legalReady || import.meta.env.DEV
export const legalLinks =
  '<a href="/privacy">Privacy</a> <a href="/terms">Terms</a>'

const blank = (value: string, label: string) =>
  value || `<mark>[${label}]</mark>`
const who = blank(operator, 'your legal name')
const law = blank(country, 'country')
const email = contact
  ? `<a href="mailto:${contact}">${contact}</a>`
  : blank('', 'contact email')
const link = (url: string, text: string) =>
  `<a href="${url}" target="_blank" rel="noreferrer">${text}</a>`
const googlePrivacy = link(
  'https://policies.google.com/privacy',
  'Google Privacy Policy',
)
const googleAccess = link(
  'https://security.google.com/settings/security/permissions',
  'Google security settings',
)
const youtubeTerms = link(
  'https://www.youtube.com/t/terms',
  'YouTube Terms of Service',
)

const privacy = `
<h1>Privacy policy</h1>
<p>PostDrop lets you upload a video and publish it as an Instagram Reel and a YouTube Short. It is run by ${who}. This page explains what PostDrop stores, why, and how to have it deleted.</p>

<h2>What we store</h2>
<ul>
  <li><b>Your PostDrop account.</b> When you sign in with Google, we receive your name, email address, profile picture and Google account ID. We also store the sign-in tokens Google issues, encrypted.</li>
  <li><b>Sessions.</b> While you’re signed in, we keep a session record with your IP address and browser type.</li>
  <li><b>Your videos and drafts.</b> The files you upload, their technical details such as length and size, and your captions, titles, descriptions and settings.</li>
  <li><b>Connected accounts.</b> If you connect Instagram or YouTube, we store that account’s ID, its name, and the access tokens needed to post for you. The tokens are encrypted.</li>
  <li><b>Publishing history.</b> For each post: the destination, the text you submitted, times, status, any error, and its link or ID.</li>
</ul>
<p>Our hosting provider also keeps short-term technical logs of requests and errors.</p>

<h2>How we use it</h2>
<p>We use this information to sign you in, save your work, publish the posts you confirm, show you what happened, and keep PostDrop secure and working. We don’t sell it, show ads, use it for advertising, or use it to train AI models. PostDrop has no analytics or advertising trackers.</p>

<h2>Google and YouTube data</h2>
<p>PostDrop uses YouTube API Services. When you connect YouTube, you give PostDrop two permissions:</p>
<ul>
  <li><b>View your YouTube account</b>, used to identify your channel and check whether a video you posted has finished processing.</li>
  <li><b>Manage your YouTube videos</b>, used only to upload the Shorts you confirm.</li>
</ul>
<p>PostDrop’s use and transfer to any other app of information received from Google APIs will adhere to the ${link('https://developers.google.com/terms/api-services-user-data-policy', 'Google API Services User Data Policy')}, including the Limited Use requirements. Google’s own handling of your data is covered by the ${googlePrivacy}.</p>
<p>You can remove PostDrop’s access at any time in your ${googleAccess}.</p>

<h2>Instagram data</h2>
<p>When you connect Instagram, we read your account ID, username and account type, and publish the Reels you confirm. You can remove PostDrop’s access in Instagram under <b>Settings → Website permissions → Apps and websites</b>.</p>

<h2>Who receives it</h2>
<ul>
  <li><b>Instagram (Meta) and YouTube (Google)</b> receive the video and text of posts you send to them. For Instagram, we create a private link to your video that expires after one hour.</li>
  <li><b>Cloudflare</b> hosts PostDrop, its database and your videos.</li>
  <li><b>Authorities</b>, if the law requires it.</li>
</ul>
<p>These companies may process data outside your country.</p>

<h2>Cookies</h2>
<p>We use only the cookies needed to sign you in and keep you signed in. Your browser also stores a small marker so that your open PostDrop tabs stay in sync.</p>

<h2>How long we keep it</h2>
<ul>
  <li><b>Drafts and videos:</b> until you delete the draft. The video is normally removed within minutes.</li>
  <li><b>Unfinished or unused uploads:</b> removed after about three days.</li>
  <li><b>Connected accounts:</b> until you disconnect them. We then delete the stored tokens and connection details straight away. For YouTube, we also erase the channel name, channel ID and video links from your publishing history within 7 days, unless you reconnect the same channel.</li>
  <li><b>YouTube details:</b> checked with YouTube about once a week. If we can’t confirm your permission for three weeks, we disconnect the channel and erase its details as above.</li>
  <li><b>Account details and publishing history:</b> until you delete your account. History stays after you delete a draft, so you still have a record of what was posted.</li>
</ul>

<h2 id="delete">Delete your data</h2>
<ol>
  <li><b>A draft and its video:</b> open Drafts, then choose the bin icon next to the draft.</li>
  <li><b>A connected account:</b> open Connected accounts, then disconnect it.</li>
  <li><b>Everything, including your PostDrop account:</b> open your account page, then choose Delete account. It takes effect immediately.</li>
</ol>
<p>Can’t sign in? Email ${email} from the address you used for PostDrop, and we’ll delete your data within 7 days.</p>
<p>Deleting data from PostDrop doesn’t remove posts already on Instagram or YouTube. Delete those there.</p>

<h2>Your rights</h2>
<p>You can ask for a copy of your data, or ask us to correct or delete it. Depending on where you live, you may have other rights, including complaining to your data protection authority.</p>

<h2>Security</h2>
<p>Connections to PostDrop are encrypted, access tokens are encrypted before they’re stored, and your videos are kept in private storage. No service is completely secure, but we’ll tell you if a breach affects you where the law requires it.</p>

<h2>Children</h2>
<p>PostDrop is for people aged 18 and over. We don’t knowingly collect data from children.</p>

<h2>Changes and contact</h2>
<p>If we change this policy, we’ll update the date on this page, and tell you in PostDrop or by email if the change is significant. Questions? Email ${email}.</p>`

const terms = `
<h1>Terms of service</h1>
<p>These terms are an agreement between you and ${who}, who runs PostDrop. By using PostDrop, you accept them. If you don’t, please don’t use it.</p>

<h2>What PostDrop does</h2>
<p>PostDrop stores videos you upload and publishes them to the Instagram and YouTube accounts you connect, when you choose. Some features may be labeled as a demo. Demo posts are simulated and never reach Instagram or YouTube.</p>

<h2>Your account</h2>
<p>You must be at least 18. Keep your Google account secure, since it’s how you sign in. Only connect accounts you own or are allowed to manage.</p>

<h2>YouTube and Instagram terms</h2>
<p>PostDrop uses YouTube API Services. <b>By using PostDrop, you agree to be bound by the ${youtubeTerms}.</b> Posts to Instagram are also covered by the ${link('https://help.instagram.com/581066165581870', 'Instagram Terms of Use')}.</p>

<h2>Your content</h2>
<p>You keep ownership of your videos and text. You allow us to store, process and send them only as needed to provide PostDrop. You confirm that you have the rights to everything you post, including music and the people who appear in it.</p>

<h2>What isn’t allowed</h2>
<ul>
  <li>Content that is illegal, infringes someone’s rights, or breaks YouTube’s or Instagram’s rules.</li>
  <li>Spam, or posting to accounts without permission.</li>
  <li>Trying to break, overload, or get around the security or limits of PostDrop.</li>
</ul>

<h2>Publishing</h2>
<p>You’re responsible for checking each post, its audience and its visibility before you confirm it. Posts can be late, fail, or be restricted or removed by Instagram or YouTube, and we can’t control that. Keep your own copy of every video, because PostDrop isn’t a backup service.</p>

<h2>Ending your use</h2>
<p>You can stop at any time and <a href="/privacy#delete">delete your data</a>. We may suspend an account that breaks these terms or puts others at risk. We may change or close PostDrop, and will give reasonable notice where we can.</p>

<h2>Our responsibility</h2>
<p>PostDrop is provided “as is”, without a promise that it will always be available or free of errors. As far as the law allows, we aren’t liable for indirect losses, such as lost income, views or data. Nothing here limits rights or liability that the law doesn’t allow us to limit.</p>

<h2>Law and changes</h2>
<p>These terms are governed by the laws of ${law}. Your local consumer rights still apply. If we make a significant change, we’ll tell you in PostDrop or by email before it takes effect.</p>

<h2>Contact</h2>
<p>Email ${email}. See also our <a href="/privacy">privacy policy</a>.</p>`

export function mountLegal(el: HTMLElement, path: string) {
  const isPrivacy = path === '/privacy'
  document.title =
    (isPrivacy ? 'Privacy policy' : 'Terms of service') + ' • PostDrop'
  el.innerHTML = `
    <div class="legal">
      <header class="bar">
        <a class="brand" href="/"><img src="/favicon.svg" alt="" width="36" height="36">PostDrop</a>
        <nav class="actions">${legalLinks}</nav>
      </header>
      ${legalReady ? '' : '<p class="notice"><b>Draft.</b> Not published yet. Highlighted details are missing.</p>'}
      <article>${isPrivacy ? privacy : terms}</article>
      <p><small>Last updated ${updated}</small></p>
    </div>`
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView()
}
