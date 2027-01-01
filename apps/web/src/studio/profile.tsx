import {
  ChevronRight,
  Check,
  EyeOff,
  History,
  House,
  Image,
  LogOut,
  Monitor,
  SlidersHorizontal,
  Trash2,
  UserRound,
} from '../shared/icons'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { sidebarCaption } from './sidebar'
import type { User } from './account'
import { authClient } from '../lib/auth-client'
import { openDialog } from '../shared/dialog'
import { Email, hideEmails, useEmailsHidden } from '../shared/email'
import { initial, useLeaving } from '../shared/page'
import { Photo } from '../shared/photo'
import { setTheme, toggleTheme, useTheme } from '../shared/theme'

const mac = /Mac|iP(hone|ad|od)/.test(navigator.userAgent)

// A small square is all that's ever shown, so the photo is kept with the user.
async function shrink(file: File) {
  const picture = await createImageBitmap(file).catch(() => {
    throw Error('That photo can’t be opened. Choose a JPG, PNG or WebP image.')
  })
  const size = 160
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, size, size)
  const scale = size / Math.min(picture.width, picture.height)
  const width = picture.width * scale,
    height = picture.height * scale
  c.imageSmoothingQuality = 'high'
  c.drawImage(picture, (size - width) / 2, (size - height) / 2, width, height)
  picture.close()
  return canvas.toDataURL('image/jpeg', 0.85)
}

function Avatar({
  name,
  photo,
  size,
}: {
  name: string
  photo?: string | null
  size: string
}) {
  return (
    <i
      className={
        'avatar grid flex-none place-items-center overflow-hidden rounded-full bg-ink text-[min(0.8125rem,16px)] font-semibold not-italic text-paper ' +
        size
      }
      aria-hidden
    >
      <Photo src={photo}>{initial(name)}</Photo>
    </i>
  )
}

const item =
  'w-full min-h-8.5 justify-start gap-2.75 rounded-lg px-2.5 text-caption font-[480] not-disabled:hover:bg-soft focus-visible:-outline-offset-2 aria-[current=page]:bg-soft max-md:min-h-10.5'

export function Profile({
  user,
  photo,
  setPhoto,
  current,
  leaving,
  signOut,
  warn,
}: {
  user: User
  photo?: string | null
  setPhoto: (photo: string | null) => void
  current: boolean
  leaving: boolean
  signOut: () => void
  warn: (text: string) => void
}) {
  const hidden = useEmailsHidden()
  // Google doesn't promise a name.
  const name = user.name.trim() || (hidden ? 'Your account' : user.email)
  const menu = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const removal = useRef<HTMLDialogElement>(null)
  const [saving, lock] = useState(false)
  const themes = useRef<HTMLDivElement>(null)
  const leave = useRef(0)
  const theme = useTheme()
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.code !== 'KeyL' || !e.shiftKey || e.altKey || e.repeat) return
      if (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return
      e.preventDefault()
      toggleTheme()
    }
    addEventListener('keydown', press)
    return () => removeEventListener('keydown', press)
  }, [])
  const close = () => menu.current?.hidePopover()
  useLeaving(close)
  useEffect(() => {
    // A finger beside it only closes it, as with the other menus. The browser
    // would also press what's there.
    const swallow = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
    }
    const press = (e: globalThis.PointerEvent) => {
      removeEventListener('click', swallow, true)
      const el = menu.current!
      if (
        e.pointerType === 'touch' &&
        el.matches(':popover-open') &&
        !el.parentElement!.contains(e.target as Node)
      )
        addEventListener('click', swallow, { capture: true, once: true })
    }
    addEventListener('pointerdown', press, true)
    return () => {
      removeEventListener('pointerdown', press, true)
      removeEventListener('click', swallow, true)
    }
  }, [])
  // A mouse opens the themes by pointing. The delay lets it cut a corner.
  function hover(e: PointerEvent, over: boolean) {
    if (e.pointerType !== 'mouse') return
    clearTimeout(leave.current)
    if (over) themes.current?.showPopover()
    else
      leave.current = window.setTimeout(
        () => themes.current?.hidePopover(),
        250,
      )
  }
  async function save(picked?: File) {
    lock(true)
    try {
      const image = picked ? await shrink(picked) : null
      const { error } = await authClient.updateUser({ image }).catch(() => {
        throw Error(
          'Can’t reach PostDrop. Check your connection, then try again.',
        )
      })
      if (error) throw Error('Your photo couldn’t be saved. Try again.')
      setPhoto(image)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      lock(false)
    }
  }
  // The menu has room for all of it, and the button for one line of each.
  const who = (whole: boolean) => (
    <>
      <Avatar
        name={name}
        photo={photo}
        size={whole ? 'size-[2.25rem]' : 'size-[min(2rem,36px)]'}
      />
      <span
        className={
          'grid min-w-0 leading-[1.35] *:overflow-hidden *:text-ellipsis ' +
          (whole
            ? ''
            : 'max-lg:hidden ' + sidebarCaption)
        }
      >
        <b className="text-sm font-[520]" dir="auto">
          {name}
        </b>
        <Email as="small" className="text-xs font-normal" address={user.email} />
      </span>
    </>
  )
  return (
    <div>
      <button
        type="button"
        className="profile w-full gap-2.5 md:justify-start md:overflow-hidden lg:[interpolate-size:allow-keywords] folding:transition-[height,padding,background-color,border-radius] rounded-control py-2 pr-3 pl-1.5 text-left hover:bg-soft in-[.narrow]:h-11 in-[.narrow]:rounded-card in-[.narrow]:py-0 in-[.narrow]:pl-[max(4px,22px-1rem)] max-md:size-11 max-md:justify-center max-md:p-0 short:in-[.narrow]:h-10 [&:has(~_:popover-open)]:bg-soft"
        popoverTarget="profile-menu"
        title={name}
        aria-label={name + ' · Profile'}
      >
        {who(false)}
        <SlidersHorizontal className={'ml-auto text-muted max-lg:hidden ' + sidebarCaption} />
      </button>
      <input
        ref={file}
        type="file"
        hidden
        accept="image/*"
        aria-label="Profile photo"
        onChange={(e) => {
          const picked = e.target.files?.[0]
          if (picked) void save(picked)
          e.target.value = ''
        }}
      />
      <div
        ref={menu}
        id="profile-menu"
        className="profile-menu fixed inset-[auto_auto_66px_12px] max-h-[calc(100svh-78px)] w-66 overflow-y-auto rounded-card bg-surface text-ink shadow-float *:p-1.25 *:not-first:border-t *:not-first:border-line max-md:absolute max-md:inset-[58px_12px_auto_auto] max-md:max-h-[calc(100svh-70px)]"
        popover="auto"
        role="group"
        aria-label="Profile"
      >
        <div className="flex items-center gap-3 px-3.5! py-3!">{who(true)}</div>
        <div>
          <button
            type="button"
            className={item}
            disabled={saving}
            onClick={() => {
              close()
              file.current?.click()
            }}
          >
            <Image className="text-muted" />
            {photo ? 'Change photo' : 'Add photo'}
          </button>
          {photo && (
            <button
              type="button"
              className={item}
              disabled={saving}
              onClick={() => {
                close()
                openDialog(removal.current)
              }}
            >
              <Trash2 className="text-muted" />
              Remove photo
            </button>
          )}
          <button
            type="button"
            className={item}
            aria-pressed={hidden}
            onClick={() => hideEmails(!hidden)}
          >
            <EyeOff className="text-muted" />
            Hide email
            {hidden && <Check className="ml-auto text-ink" />}
          </button>
          <a
            href="#account"
            className={item}
            aria-current={current ? 'page' : undefined}
            onClick={close}
          >
            <UserRound className="text-muted" />
            Your account
          </a>
        </div>
        <div
          onPointerEnter={(e) => hover(e, true)}
          onPointerLeave={(e) => hover(e, false)}
        >
          <button
            type="button"
            className={
              item + ' [anchor-name:--theme] [&:has(+_:popover-open)]:bg-soft'
            }
            popoverTarget="theme-menu"
            popoverTargetAction="show"
            aria-label="Theme"
            aria-keyshortcuts={mac ? 'Shift+Meta+L' : 'Control+Shift+L'}
          >
            <Monitor className="text-muted" />
            Theme
            {/* Phones have no such keys. */}
            <span className="ml-auto flex gap-0.75 pointer-coarse:invisible" aria-hidden>
              {(mac ? ['⇧', '⌘', 'L'] : ['Ctrl', 'Shift', 'L']).map((key) => (
                <kbd
                  key={key}
                  className="min-w-5 rounded-[5px] border border-line px-1 py-0 text-center [font-family:inherit] text-2xs leading-[18px] text-muted"
                >
                  {key}
                </kbd>
              ))}
            </span>
            <ChevronRight className="text-muted" />
          </button>
          <div
            ref={themes}
            id="theme-menu"
            className="theme-menu w-36 rounded-card bg-surface p-1.25 text-ink shadow-float"
            popover="auto"
            role="group"
            aria-label="Theme"
          >
            {(['light', 'dark', 'system'] as const).map((name) => (
              <button
                key={name}
                type="button"
                className={item}
                aria-pressed={theme === name}
                onClick={() => setTheme(name)}
              >
                {name[0].toUpperCase() + name.slice(1)}
                <Check className="ml-auto text-ink opacity-0 in-aria-pressed:opacity-100" />
              </button>
            ))}
          </div>
        </div>
        <div>
          <a className={item} href="/home">
            <House className="text-muted" />
            Home page
          </a>
          {/* Beside the studio, so nothing unsaved is in the way. */}
          <a
            className={item}
            href="/changelog"
            target="_blank"
            rel="noreferrer"
            onClick={close}
          >
            <History className="text-muted" />
            What’s new
          </a>
        </div>
        <div>
          <button
            type="button"
            className={item}
            disabled={leaving}
            onClick={() => {
              close()
              signOut()
            }}
          >
            <LogOut className="text-muted" />
            {leaving ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </div>
      <dialog className="review" tabIndex={-1} ref={removal} aria-label="Remove photo">
        <h2>Remove your photo?</h2>
        <p>Your initial will show instead. You can add a photo again anytime.</p>
        <div className="bar">
          <button
            type="button"
            className="secondary"
            onClick={() => removal.current?.close()}
          >
            Keep photo
          </button>
          <button
            type="button"
            className="primary danger"
            onClick={() => {
              removal.current?.close()
              void save()
            }}
          >
            Remove photo
          </button>
        </div>
      </dialog>
    </div>
  )
}
