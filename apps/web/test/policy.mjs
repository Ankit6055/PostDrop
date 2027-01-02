import test from 'node:test'
import assert from 'node:assert/strict'
import { policies } from '../src/legal/policy.ts'

test('without an operator the pages say what is missing and invent nothing', () => {
  const { privacy, terms, notice } = policies({ name: ' ' })
  assert.match(notice, /legal name, a contact address, and the country/)
  for (const page of [privacy, terms]) {
    assert.doesNotMatch(page, /mailto:|undefined|laws of|\[/)
    assert.match(page, /operator of this site/)
    assert.match(page, /hasn’t published a contact address/)
  }
})
test('an operator’s details appear everywhere, as text', () => {
  const { privacy, terms, notice } = policies({ name: 'A <b> & Co', contact: 'help@example.org', country: 'Freedonia' })
  assert.equal(notice, '')
  for (const page of [privacy, terms]) {
    assert.match(page, /A &#60;b&#62; &#38; Co/)
    assert.match(page, /mailto:help@example\.org/)
    assert.doesNotMatch(page, /hasn’t published/)
  }
  assert.match(terms, /laws of Freedonia/)
})
test('the privacy policy covers what YouTube requires and what PostDrop does', () => {
  const { privacy, terms } = policies({})
  for (const text of [
    /YouTube API Services/,
    /https:\/\/policies\.google\.com\/privacy/,
    /https:\/\/security\.google\.com\/settings\/security\/permissions/,
    /three permissions/,
    /which Google account each channel was connected with/,
    /View YouTube Analytics reports/,
    /See, edit, and permanently delete your YouTube videos/,
    /View monetary YouTube Analytics reports/,
    /kept for 28 days/,
    /whole Google account at once/,
    /age group, gender, country and city/,
    /by ourselves, during its first week/,
    /at different moments, is kept for 28 days/,
    /for a week after you last looked at Analytics, we also read those by ourselves/,
    /stories that ended are kept for up to 28 days/,
    /posts you’re a collaborator on/,
    /OpenAI.*only when you send a message in Chat/,
    /doesn’t receive the video itself/,
    /Memories:/,
    /Unsaved work/,
    /What you saw last/,
    /removed when you sign out, or when PostDrop next opens after a week/,
    /after about a day/,
    /a week after they were read/,
    /up to 6 days/,
    /within 7 days of disconnecting/,
    /id="delete"/,
  ])
    assert.match(privacy, text)
  assert.match(terms, /https:\/\/www\.youtube\.com\/t\/terms/)
})
