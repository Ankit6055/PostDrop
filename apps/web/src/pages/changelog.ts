// What changed, for the people who use PostDrop. Newest first. Leave out what
// they wouldn't notice, and group small things. README.md says how to add one.
import { picture } from './picture'

type Entry = {
  // The address of the entry, as in /changelog#analytics. Never change it.
  id: string
  // The day it went live.
  date: string
  title: string
  body: string
}

export const entries: Entry[] = [
  {
    id: 'move-a-scheduled-post',
    date: '2027-01-02',
    title: 'Move a scheduled post to another account',
    body: `
<p>Picked the wrong account? Choose another one in the draft and press <b>Update schedule</b>. The new account takes over and keeps the time you had planned.</p>
${picture('move-a-scheduled-post', 'The Scheduled page, with posts grouped by day. Each has its cover, its time and an Edit schedule button.')}
<ul>
<li><b>Delete from Scheduled.</b> Open the menu beside a post to delete it, without going through its draft.</li>
<li><b>Your usual accounts.</b> A new post starts with the accounts you picked last time. This is remembered in your browser only.</li>
<li><b>Long names and large text.</b> Buttons, numbers and dates stay in place beside long account names, and when you enlarge the text.</li>
</ul>`,
  },
  {
    id: 'analytics',
    date: '2026-12-31',
    title: 'Analytics that start with your newest post',
    body: `
<p>A post shows up in Analytics soon after it goes out, with the numbers the platform has so far. Before, it could take days.</p>
${picture('analytics', 'Analytics of a sample Instagram account: followers, views, reach, interactions and engagement, above a chart of views by day.')}
<ul>
<li><b>More about each account.</b> See how a post grows, what did best, who interacted and, on Instagram, when your followers are online.</li>
<li><b>Clear about gaps.</b> If a platform doesn’t answer, the rest still loads, and the page says what is missing or older.</li>
<li><b>Pictures in Scheduled and Drafts.</b> Find a post by its cover instead of its file name.</li>
<li><b>Reasons you can act on.</b> When Instagram can’t use a video, PostDrop says why and lets you add another version right there. <a href="/guides/instagram-reel-300-mb-limit">How to fix a Reel that’s over 300 MB</a>.</li>
<li><b>A new tab bar on phones.</b> It floats over the page and shrinks while you scroll.</li>
</ul>`,
  },
  {
    id: 'accounts',
    date: '2026-12-30',
    title: 'See how every account is doing',
    body: `
<p>The Accounts page now answers three questions at a glance: can PostDrop post here, what goes out next, and what went out last.</p>
${picture('accounts', 'The Connected accounts page with one sample Instagram account and one YouTube channel, each with its access, next post and last published post.')}
<ul>
<li><b>Lost access is easy to spot.</b> If an account has to be reconnected, you see which scheduled posts that affects.</li>
<li><b>Shorts open as Shorts.</b> View post now opens the Shorts player instead of the ordinary video page.</li>
<li><b>Better on small screens.</b> PostDrop fits small, folded and sideways phones.</li>
</ul>`,
  },
  {
    id: 'publishing',
    date: '2026-12-29',
    title: 'Publishing to YouTube Shorts is on',
    body: `
<p>PostDrop now publishes real posts. Connect a YouTube channel, upload a video, and post it right away or schedule it. Nothing goes out until you confirm it.</p>
${picture('create', 'The Create page with a Reel caption and a Short title side by side with a phone that previews the post.')}
<ul>
<li><b>Covers from the preview.</b> Pick a frame of your video or use your own image, and see it on the phone as you choose.</li>
<li><b>Follow each post.</b> After you publish, see how far it has got on every account.</li>
<li><b>Keep writing while you upload.</b> Uploads carry on by themselves after a lost connection.</li>
<li><b>Show only some accounts.</b> With two or more accounts, a menu in the sidebar chooses which ones you see.</li>
<li><b>History by day.</b> Each video has one entry, with its cover and a link to every post.</li>
</ul>`,
  },
]
