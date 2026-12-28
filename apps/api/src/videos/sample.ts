import type { Caption, Comments, Details, Playlist } from './types'

// What the demo shows for any video. Nothing done to it is kept.
export const details = (video: string): Details => ({
  title: 'A sunrise worth the 4 a.m. alarm',
  description: 'The whole route is on my channel.\n\n#hiking #sunrise',
  tags: ['hiking', 'sunrise hike'],
  link: 'https://www.youtube.com/watch?v=' + encodeURIComponent(video),
})
export const comments = (held: boolean): Comments => ({
  next: '',
  comments: held
    ? [
        {
          id: 'held-1',
          author: '@deals4you',
          text: 'Check my page for free followers',
          at: Date.now() - 7200000,
          likes: 0,
          replies: [],
          open: true,
        },
      ]
    : [
        {
          id: 'one',
          author: '@mira.walks',
          text: 'Which trail is this? The light at the end is unreal.',
          at: Date.now() - 5400000,
          likes: 14,
          replies: [
            {
              id: 'one.1',
              author: '@sample',
              text: 'The north ridge. Start early!',
              at: Date.now() - 3600000,
            },
          ],
          open: true,
        },
        {
          id: 'two',
          author: '@tomoutside',
          text: 'More of these please',
          at: Date.now() - 86400000,
          likes: 3,
          replies: [],
          open: true,
        },
      ],
})
export const playlists: Playlist[] = [
  { id: 'PLsample1', title: 'Mountain mornings' },
  { id: 'PLsample2', title: 'Gear I use' },
]
export const captions: Caption[] = [
  { id: 'sample', language: 'en', name: '', automatic: true },
]
