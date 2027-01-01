// Answers to what creators search for. The limits come from Meta's reference and
// are the ones apps/api/src/media/video.ts checks. Change both together.
import { picture } from './picture'

const reference =
  'https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media'

export const guides = [
  {
    path: '/guides/instagram-reel-300-mb-limit',
    title: 'How to fix a Reel that’s over 300 MB',
    description:
      'Scheduling tools can only send Instagram Reels up to 300 MB. Find the right bitrate for your video’s length, then export it again with HandBrake or FFmpeg.',
    date: '2027-01-02',
    body: `
<h1>How to fix a Reel that’s over 300 MB</h1>
<p>Apps that post to Instagram for you can send a Reel of up to <b>300 MB</b>. If yours is larger, export it again at a lower bitrate. For a 90-second video, 20 Mbps is enough to fit, and you don’t need to lower the resolution below 1080 × 1920.</p>
<p>This limit is for scheduling tools, which use Instagram’s API. Posting by hand in the Instagram app follows its own rules.</p>

<h2>Which bitrate to use</h2>
<p>File size depends on length and bitrate, not on resolution. These values leave some room below 300 MB, with sound at 128 kbps.</p>
<div class="overflow-x-auto" tabindex="0" role="group" aria-label="Bitrates by length">
<table>
<thead><tr><th scope="col">Length</th><th scope="col">Video bitrate</th><th scope="col">File size, about</th></tr></thead>
<tbody>
<tr><td>1 min</td><td>20 Mbps</td><td>151 MB</td></tr>
<tr><td>1.5 min</td><td>20 Mbps</td><td>226 MB</td></tr>
<tr><td>2 min</td><td>18 Mbps</td><td>272 MB</td></tr>
<tr><td>3 min</td><td>12 Mbps</td><td>273 MB</td></tr>
<tr><td>5 min</td><td>7 Mbps</td><td>267 MB</td></tr>
<tr><td>10 min</td><td>3.5 Mbps</td><td>272 MB</td></tr>
</tbody>
</table>
</div>
<p>For another length, divide 2,400 by the number of seconds. That is the most Mbps that fits, so go about 10% lower. Never go above 25 Mbps, which is a limit of its own.</p>

<h2>Export it again with HandBrake</h2>
<p>HandBrake is free, for Mac, Windows and Linux.</p>
<ol>
<li>Open your video and choose the <b>MP4</b> format.</li>
<li>Turn on <b>Web Optimized</b>. Instagram asks for files that are saved this way.</li>
<li>Under Video, choose <b>H.264</b> and set <b>Avg Bitrate</b> to the number from the table. HandBrake counts in kbps, so 12 Mbps is 12000.</li>
<li>Under Audio, choose <b>AAC</b> at 128 kbps.</li>
<li>Start the export, then check the size of the new file.</li>
</ol>

<h2>Or with FFmpeg</h2>
<p>This is for a vertical video of 3 minutes. Change <code>12M</code> for other lengths.</p>
<pre tabindex="0"><code>ffmpeg -i original.mov -vf scale=1080:-2 \\
  -c:v libx264 -b:v 12M -maxrate 20M -bufsize 24M \\
  -pix_fmt yuv420p -c:a aac -b:a 128k -ar 48000 -ac 2 \\
  -movflags +faststart reel.mp4</code></pre>

<h2>If it’s still refused</h2>
<p>Size isn’t the only limit. A Reel sent by an app also needs:</p>
<ul>
<li>MP4 or MOV, with H.264 or HEVC video and 4:2:0 color</li>
<li>23 to 60 frames per second, progressive and not interlaced</li>
<li>at most 1920 pixels across, and 9:16 to fill the screen</li>
<li>between 3 seconds and 15 minutes</li>
<li>AAC sound, mono or stereo, at up to 48 kHz</li>
</ul>
<p>These come from <a href="${reference}" target="_blank" rel="noreferrer">Meta’s reference for Reels</a>, as of January 2027.</p>

<h2>Keep the original for YouTube</h2>
<p>YouTube accepts much larger files, so there’s no need to send it the smaller one. In PostDrop, upload your original and press <b>Add a video for Instagram</b> to add the smaller version. Both stay in one draft, each with its own text and time.</p>
${picture('instagram-limit', 'A draft in PostDrop. It says that the video is 412.6 MB and Instagram takes up to 300 MB, with a button to add a video for Instagram.')}
<p>PostDrop checks the size and everything in the list above when you upload, so you know before the post is due. YouTube is opening first and is still being tested. Instagram is coming soon.</p>`,
  },
]
