# PostDrop sidebar review

Reviewed 25 December 2026. GitHub listed no open PR. The review covers the changes from `66fbd36` through `f5a1996` on main and the pending animation in the working tree. The original four-file pending patch had SHA-256 `1d1e83ed1d8a1e2a7a219302dc6d69064dde00f98efba4ba49c967d6c9234cd0`. Line numbers below refer to that version. Tests ran with local demo users.

## Resolution

All six findings are fixed locally. Claude Opus 5.6 ran at medium effort. I reviewed the resulting diff and independently reran the browser checks and full suite. I found no remaining blocker in the scoped changes.

| Finding | Change | Verification |
| --- | --- | --- |
| 1. Resize | [useSlide](apps/web/src/studio/sidebar.tsx#L98) tracks whether the navigation is visible and records its current tab when it appears. | After resizing from desktop to phone, Scheduled slid horizontally from Calendar. On returning to desktop, Calendar slid vertically from Drafts. Neither resize started a slide. |
| 2. Interrupted navigation | The hook measures the current position before cancelling its own animation. Leaving for Your account cancels the slide. | At 70ms into the interrupted slide, opening Your account left zero active animations. Returning to History started only the fade, with a 0px vertical offset. |
| 3. Reduced motion | [The media query subscription](apps/web/src/shared/page.tsx#L19) now observes changes to the motion preference. | Switching on reduced motion stopped the current animation. Further navigation remained still. |
| 4. Hidden phone bar | [The sidebar](apps/web/src/studio/sidebar.tsx#L153) disables its highlight on phones. The planning switcher runs independently. | Switching to Drafts on a phone started zero animations. Scheduled and History still moved horizontally. |
| 5. Unbounded wait | [The browser helper](apps/web/test/highlight.mjs#L12) sets an explicit motion preference and uses Playwright waits with a six-second timeout and destination labels. | The previous polling loop is gone. The helper runs on a separate page so its animation controls do not affect the rest of the suite. |
| 6. Missed regressions | [Motion assertions](apps/web/test/highlight.mjs#L90) check start, progress at 60ms, alignment at 200ms, interruptions, both axes and link order. | I disabled the planning slide again in the isolated checkout. The new test failed with `.planning to scheduled did not slide once`. I restored the file and compared all six source and test files with the passing workspace. |

### Final checks

- `./check.sh` exited successfully, including the typecheck, production build, header check, 151 Node tests and all three Chrome suites.
- All 16 combinations of viewport and theme listed below passed again on the fixed code. So did the profile, history, keyboard, persistence and storage checks.
- `git diff --check` passed. Checks used local demo data in Chrome. No live provider or deployment checks were performed.

## Original findings in the pending animation

1. **Medium · The first slide after resizing can disappear.** In `apps/web/src/studio/sidebar.tsx` lines 97–127 and 143–146, the effect watches only the view. Open Calendar at 1200px, resize to 390px and select Scheduled. The phone switcher has no previous selection. Go back to desktop from Drafts and select Calendar. The stored link has been detached. Chrome showed no animation in either case. Refresh the starting position when the active navigation changes, without animating the resize.
2. **Medium · An interrupted slide can survive a visit to Your account.** In the same hook, the early return for a page without a tab skips cancellation. A quick return to the same tab combines a stale transform with the fade. In Chrome, holding the Calendar to History slide at 70ms left the returning highlight 70px above History. Track and cancel the hook's own animation on exit. Preserve the current position when switching directly between tabs.
3. **Low · Turning on reduced motion leaves a running slide active.** The preference is sampled only on a view change. Chrome retained the active animation when the setting changed mid-slide. Stop active motion when the preference changes and leave the highlight on the selected link.
4. **Low · The phone bottom bar animates invisible elements.** The sidebar measures and animates a hidden pill even though `apps/web/src/studio/studio.css` lines 1768–1770 hide it. In Chrome, switching to Drafts on a phone started a zero-distance animation on a hidden element. Disable this work for the bottom bar and keep the phone planning switcher active.
5. **Medium · The test can wait indefinitely.** In `apps/web/test/studio.mjs` lines 651–676, the loop inside page.evaluate has no deadline if the link never becomes current. Use a bounded wait that identifies the failed destination. Set the expected motion preference explicitly before measuring.
6. **Medium · The motion assertions miss regressions.** The test checks start and endpoint on the collapsed rail. It never requires progress at 60ms, horizontal movement, or motion on the expanded sidebar. In an isolated copy I disabled the phone planning slide and the entire suite still passed. Check actual movement, interruption, final alignment and the responsive cases above. Assert the requested Analytics and History order directly.

## Feature and security review

- The order and toggle commit keeps the same button mounted for keyboard focus. Analytics precedes History in the desktop link list. Phones group Calendar, Scheduled and History. Tablet mode suppresses the toggle. The preference stores only wide or narrow and handles unavailable storage.
- The highlight uses the current link, ignores pointer events and sits behind the icon and text. The navigation remains a set of ordinary hash links. Review included both palettes, hover and focus styles, badge labels, the profile menu and the phone layout.
- No security defect identified in the scoped diff. The hash is checked against own keys of the view map. Links use fixed destinations. React renders label text and counts, the DOM query is constant, and animation offsets come from layout measurements. The decorative layer adds no input, external URL, request or privilege. Test selectors use fixed local fixtures.
- No changes to credentials, authentication, authorization, database queries, dependencies, lockfiles, security headers or publishing endpoints. The security conclusion covers these UI changes only. Local demo checks do not establish live provider behavior.

## Verification before fixes

I exported the reviewed files to an isolated checkout and used a fresh local database and test secret. Chrome passed the following checks in both dark and light mode. These checks cover the final state of the UI. The interrupted and missing animations above required separate checks during the transition.

| View | Viewport sizes in CSS pixels | Checks |
| --- | --- | --- |
| Expanded | 1200 × 800 | All seven links, order, keyboard navigation, selected link and pointer target |
| Collapsed | 1200 × 480, 961 × 561 | Same seven links, toggle, active highlight bounds |
| Tablet | 960 × 560, 741 × 480 | Automatic rail, no toggle, all links |
| Phone | 740 × 820, 390 × 750, 320 × 700 | Five primary links, three planning links, correct selection, no horizontal page overflow |

I also checked the profile menu and account route, Back and Forward, reload persistence, an unknown route, and toggling when local storage throws. No page errors or content security policy violations surfaced.

For the negative control, I disabled only the planning slide in the isolated checkout. The original suite passed all 151 Node tests and all three browser suites despite that regression. I then restored the original file.
