// What the API and the web app both know about a video on YouTube.
export type Details = {
  title: string
  description: string
  tags: string[]
  link: string
}
export type Reply = { id: string; author: string; text: string; at: number }
export type Comment = Reply & {
  likes: number
  replies: Reply[]
  // Whether it can be replied to.
  open: boolean
}
// `next` asks for the page after this one, if there is one.
export type Comments = { comments: Comment[]; next: string }
export type Playlist = { id: string; title: string }
export type Caption = {
  id: string
  language: string
  name: string
  // Made by YouTube from the sound.
  automatic: boolean
}
