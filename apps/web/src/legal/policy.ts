// The text of the privacy policy and the terms, apart from the page, so tests
// can read it with and without the details of whoever runs PostDrop.

// Set these where the site is built, as in README.md. What is missing is said
// to be missing. Nothing may be made up here.
export type Operator = { name?: string; contact?: string; country?: string }
export const updated = '2 January 2027'

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
const link = (url: string, text: string) =>
  `<a href="${url}" target="_blank" rel="noreferrer">${text}</a>`
const googlePrivacy = link(
  'https://policies.google.com/privacy',
  'Google Privacy Policy',
)
export const googleAccessUrl =
  'https://security.google.com/settings/security/permissions'
const googleAccess = link(googleAccessUrl, 'Google security settings')
const youtubeTerms = link(
  'https://www.youtube.com/t/terms',
  'YouTube Terms of Service',
)

export function policies(o: Operator) {
  const name = escape(o.name?.trim() ?? '')
  const contact = escape(o.contact?.trim() ?? '')
  const country = escape(o.country?.trim() ?? '')
  const email = `<a href="mailto:${contact}">${contact}</a>`
  const missing = [
    !name && 'the operator’s legal name',
    !contact && 'a contact address',
    !country && 'the country whose law applies',
  ].filter((x) => x !== false)
  const notice = missing.length
    ? `<b>Some details are missing.</b> This site hasn’t published ${new Intl.ListFormat('en').format(missing)} yet. Everything else on this page describes how PostDrop works today.`
    : ''
  const noContact =
    'This site hasn’t published a contact address yet. Until it does, use the steps under <a href="/privacy#delete">Delete your data</a>, which need nobody’s help.'

  const privacy = `
<h1>Privacy policy</h1>
<p>PostDrop lets you upload a video and publish it as an Instagram Reel and a YouTube Short. It is run by ${name || 'the operator of this site'}. This page explains what PostDrop stores, why, and how to delete it.</p>

<h2>What we store</h2>
<ul>
  <li><b>Your PostDrop account.</b> When you sign in with Google, we receive your name, email address, profile picture and Google account ID. We also store the sign-in tokens Google issues, encrypted.</li>
  <li><b>Sessions.</b> When you sign in, we store a session record with your IP address and browser type.</li>
  <li><b>Your videos, images and drafts.</b> The files you upload, cover images made from them, their technical details such as length and size, and your captions, titles, descriptions and settings.</li>
  <li><b>Connected accounts.</b> If you connect Instagram or YouTube, we store that account’s ID, its name, and the access tokens needed to work for you. For YouTube, we also store the email address of the Google account you connected it with. The tokens are encrypted. We keep a link to the account’s profile picture for up to 7 days at a time, to show it next to the name.</li>
  <li><b>Statistics,</b> only if you allow them. When you open Analytics, we keep a copy of the answer from Instagram or YouTube: totals such as views, reach, watch time, likes and followers, summaries of your audience by age group, gender, country and city, the hours your followers are online, and the titles, links and numbers of your posts, of posts you’re a collaborator on, and of your stories. For a post you published with PostDrop, we also ask how many views, likes and comments it has by ourselves, during its first week, to show you how it grows. Instagram forgets a story’s numbers after a day, so for a week after you last looked at Analytics, we also read those by ourselves every few hours. For YouTube this also includes what people searched for to find you, how long they keep watching, how often each thumbnail was seen, and, if you allow it, your estimated revenue.</li>
  <li><b>Memories,</b> only if you use Chat: the preferences you save or ask the assistant to remember. We also count how many messages you send it each day. The conversation itself stays in your browser tab, and we don’t store it.</li>
  <li><b>Publishing history.</b> For each post: the destination, the text you submitted, times, status, any error, and its link or ID.</li>
</ul>
<p>Our hosting provider also keeps short-term technical logs of requests and errors. We remove tokens and web addresses from the errors we log.</p>

<h2>How we use it</h2>
<p>We use this information to sign you in, save your work, publish the posts you confirm, show you what happened and how your posts did, and keep PostDrop secure and working. We don’t sell it, show ads, use it for advertising, or use it to train AI models. PostDrop has no trackers that measure how you use this site.</p>

<h2>Google and YouTube data</h2>
<p>PostDrop uses YouTube API Services. When you connect YouTube, PostDrop asks for these three permissions:</p>
<ul>
  <li><b>Manage your YouTube videos</b>, used only to upload the Shorts you confirm, with the labels and brand partner you choose, and set their thumbnails.</li>
  <li><b>View your YouTube account</b>, used to identify your channel, check how a video you posted was processed and who can see it, and show your subscriber count, your videos and how their views, likes and comments grow in Analytics.</li>
  <li><b>View YouTube Analytics reports</b>, used to show your channel’s statistics to you. This one is optional. Posting works without it. With it, PostDrop also asks YouTube to prepare a daily report of how often your thumbnails were seen.</li>
</ul>
<p>Two more are only asked for when you turn on what needs them:</p>
<ul>
  <li><b>See, edit, and permanently delete your YouTube videos, ratings, comments and captions</b>, used to show the comments on a video you open and to do what you choose there: reply, approve or hide a comment, change the title, description and tags, add the video to a playlist, or add captions. Google has no smaller permission for this. PostDrop never deletes a video, and doesn’t store comments, playlists or captions.</li>
  <li><b>View monetary YouTube Analytics reports</b>, used to show you your estimated revenue and how the ads on your videos did.</li>
</ul>
<p>It also asks Google for your email address, used only to show you which Google account each channel was connected with.</p>
<p>PostDrop’s use and transfer to any other app of information received from Google APIs will adhere to the ${link('https://developers.google.com/terms/api-services-user-data-policy', 'Google API Services User Data Policy')}, including the Limited Use requirements. Google’s own handling of your data is covered by the ${googlePrivacy}.</p>
<p>When you disconnect a YouTube channel in PostDrop, we ask Google right away to end the access. Google ends it for the whole Google account at once, so other channels you connected with the same Google account have to be connected again, and signing in to PostDrop with it may ask for permission again. Videos on YouTube aren’t affected. You can also remove PostDrop’s access yourself at any time in your ${googleAccess}.</p>

<h2>Instagram data</h2>
<p>When you connect Instagram, we read the ID and username of each account you share, and publish the Reels you confirm. We read the statistics of your account, posts and stories when you open Analytics. Those of a post you published with PostDrop we also read during its first week, and those of your stories for a week after you last looked. Meta also makes this kind of login ask for access to your messages. PostDrop doesn’t read or send any. Disconnecting deletes our access tokens. To remove PostDrop from Meta’s own list too, open <b>Integrations → Connected apps</b> in your Meta business settings.</p>

<h2>Who receives it</h2>
<ul>
  <li><b>Instagram (Meta) and YouTube (Google)</b> receive the video, image and text of posts you send to them. For Instagram, we create private links to your video and cover that expire after one hour.</li>
  <li><b>Google and Meta</b> also deliver your profile picture, those of your connected accounts and the pictures of your posts in Analytics straight to your browser, so they can see your IP address.</li>
  <li><b>OpenAI</b>, only when you send a message in Chat. It receives your message and the conversation so far, your memories, the plan you’re working on, your time zone, the names of the connected accounts you’re viewing, and your video’s file name, length and whether each platform takes it. It doesn’t receive the video itself, your email address, your access tokens or your statistics. OpenAI may keep messages and answers for up to 30 days to detect abuse, and doesn’t train its models on them by default, as its ${link('https://developers.openai.com/api/docs/guides/your-data', 'data controls')} explain.</li>
  <li><b>Cloudflare</b> hosts PostDrop, its database and your videos.</li>
  <li><b>Authorities</b>, if the law requires it.</li>
</ul>
<p>These companies may process data outside your country.</p>

<h2 id="cookies">Cookies and browser storage</h2>
<p>We use only the cookies needed to sign you in and keep you signed in. PostDrop also stores a few things in your browser:</p>
<ul>
  <li><b>Unsaved work.</b> The text, settings and file details of a post you haven’t saved, kept only while you connect an account or sign in again, and on a phone also while PostDrop is out of sight, so that you don’t lose them. They are removed when PostDrop opens again in that browser tab, or when you close it.</li>
  <li><b>What you saw last.</b> A copy of your name, email address, profile picture, connected accounts, drafts, posts and statistics as PostDrop last showed them, so that it opens at once. It’s removed when you sign out, or when PostDrop next opens after a week without a visit.</li>
  <li><b>PostDrop’s own files,</b> so that it opens without waiting for them. They hold nothing about you.</li>
  <li><b>Your choices,</b> such as the theme, the calendar view, the accounts you view, the sidebar’s width and whether email addresses are hidden. They stay until you clear your browser’s data.</li>
  <li><b>A small marker</b> that tells your open PostDrop tabs when you sign in or out.</li>
</ul>

<h2>How long we keep it</h2>
<ul>
  <li><b>Drafts, videos and images:</b> until you delete the draft. Its files are normally removed within minutes.</li>
  <li><b>Memories:</b> until you delete them, or your account. The count of messages is deleted after about a week.</li>
  <li><b>Unfinished or unused uploads:</b> removed after about a day.</li>
  <li><b>Statistics:</b> copies are deleted a week after they were read, or when you disconnect the account. The numbers of stories that ended are kept for up to 28 days. How often your YouTube thumbnails were seen, and how many views, likes and comments your posts had at different moments, is kept for 28 days.</li>
  <li><b>Changes on YouTube:</b> we count how many you make each day, to share YouTube’s limits fairly, and delete the count after a week.</li>
  <li><b>Connections you started but didn’t confirm:</b> removed after about ten minutes. Google or Instagram may still list PostDrop, which you can remove there.</li>
  <li><b>Connected accounts:</b> until you disconnect them. We then delete the connection straight away. If Google can’t be reached at that moment, we keep an encrypted token apart for up to 6 days, only to keep asking Google to end the access.</li>
  <li><b>YouTube details in your history:</b> the channel’s name and ID and the video links are erased within 7 days of disconnecting, unless you reconnect the same channel.</li>
  <li><b>YouTube details of connected channels:</b> checked with YouTube about once a week. If we can’t confirm your permission for three weeks, we disconnect the channel and erase its details as above. Links to videos you deleted on YouTube are removed.</li>
  <li><b>Account details and publishing history:</b> until you delete your account. History stays after you delete a draft, so you still have a record of what was posted.</li>
  <li><b>Backups:</b> our hosting provider can restore the database to an earlier moment for up to 30 days, so deleted records can remain in those backups for that long.</li>
</ul>

<h2 id="delete">Delete your data</h2>
<ol>
  <li><b>A draft and its video:</b> open Drafts, then choose the bin icon next to the draft. Once it’s published everywhere it goes, it’s in History instead.</li>
  <li><b>A memory:</b> open Chat, choose Memory, then the bin icon next to it. You can also ask the assistant to forget it.</li>
  <li><b>A connected account:</b> open Connected accounts, then disconnect it.</li>
  <li><b>Everything, including your PostDrop account:</b> open your account page, then choose Delete account. It deletes your drafts, files, memories, history, statistics and connections, and asks Google to end access to your YouTube channels. It has to wait while a post is being published.</li>
</ol>
${contact ? `<p>Can’t sign in? Email ${email} from the address you used for PostDrop, and we’ll delete your data within 7 days.</p>` : ''}
<p>Deleting data from PostDrop doesn’t remove posts already on Instagram or YouTube. Delete those there.</p>

<h2>Your rights</h2>
<p>${contact ? `You can ask for a copy of your data, or ask us to correct or delete it, by emailing ${email}. ` : ''}Depending on where you live, you may have rights to see, correct or delete your data, and to complain to your data protection authority.</p>

<h2>Security</h2>
<p>Connections to PostDrop are encrypted, access tokens are encrypted before they’re stored, and your videos are kept in private storage. No service is completely secure, but we’ll tell you if a breach affects you where the law requires it.</p>

<h2>Children</h2>
<p>PostDrop is for people aged 18 and over. We don’t knowingly collect data from children.</p>

<h2>Changes and contact</h2>
<p>If we change this policy, we’ll update the date on this page, and tell you in PostDrop or by email if the change is significant. ${contact ? `Questions or complaints? Email ${email}.` : noContact}</p>`

  const terms = `
<h1>Terms of service</h1>
<p>These terms are an agreement between you and ${name || 'the operator of this site'}, who runs PostDrop. By using PostDrop, you accept them. If you don’t, please don’t use it.</p>

<h2>What PostDrop does</h2>
<p>PostDrop stores videos you upload and publishes them to the Instagram and YouTube accounts you connect, when you choose. In Chat, an AI assistant prepares posts for you. It can get things wrong, so check what it prepared before you confirm it. Some features may be labeled as a demo. Demo posts are simulated and never reach Instagram or YouTube.</p>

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
<p>You’re responsible for checking each post, its audience and its visibility before you confirm it. Posts can be late, fail, or be restricted or removed by Instagram or YouTube, and we can’t control that. YouTube may give a video another visibility than you chose, and PostDrop tells you when it sees that. Keep your own copy of every video, because PostDrop isn’t a backup service.</p>

<h2>Ending your use</h2>
<p>You can stop at any time and <a href="/privacy#delete">delete your data</a>. We may suspend an account that breaks these terms or puts others at risk. We may change or close PostDrop, and will give reasonable notice where we can.</p>

<h2>Our responsibility</h2>
<p>PostDrop is provided “as is”, without a promise that it will always be available or free of errors. As far as the law allows, we aren’t liable for indirect losses, such as lost income, views or data. Nothing here limits rights or liability that the law doesn’t allow us to limit.</p>

<h2>Law and changes</h2>
<p>${country ? `These terms are governed by the laws of ${country}. Your local consumer rights still apply.` : 'Your local consumer rights apply.'} If we make a significant change, we’ll tell you in PostDrop or by email before it takes effect.</p>

<h2>Contact</h2>
<p>${contact ? `Email ${email}.` : noContact} See also our <a href="/privacy">privacy policy</a>.</p>`

  return { privacy, terms, notice }
}
