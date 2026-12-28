import {
  ChevronRight,
  Check,
  EyeOff,
  House,
  Image,
  LogOut,
  Monitor,
  SlidersHorizontal,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { User } from './account'
import { authClient } from '../lib/auth-client'
import { initial } from '../shared/page'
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
  const [broken, fail] = useState<string>()
  return (
    <i
      className={
        'avatar grid flex-none place-items-center overflow-hidden rounded-full bg-ink text-[min(0.8125rem,16px)] font-semibold not-italic text-paper ' +
        size
      }
      aria-hidden
    >
      {photo && photo !== broken ? (
        <img
          className="size-full object-cover"
          src={photo}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => fail(photo)}
        />
      ) : (
        initial(name)
      )}
    </i>
  )
}

const item =
  'w-full min-h-8.5 justify-start gap-2.75 rounded-lg px-2.5 text-caption font-[480] not-disabled:hover:bg-soft focus-visible:-outline-offset-2 aria-[current=page]:bg-soft max-md:min-h-10.5'

export function Profile({
  user,
  current,
  leaving,
  signOut,
  warn,
}: {
  user: User
  current: boolean
  leaving: boolean
  signOut: () => void
  warn: (text: string) => void
}) {
  // Google doesn't promise a name.
  const name = user.name.trim() || user.email
  const menu = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const removal = useRef<HTMLDialogElement>(null)
  const [photo, setPhoto] = useState(user.image)
  const [saving, lock] = useState(false)
  const themes = useRef<HTMLDivElement>(null)
  const leave = useRef(0)
  const theme = useTheme()
  const [hidden, hide] = useState(() => {
    try {
      return localStorage.getItem('postdrop-email') === 'hidden'
    } catch {
      return false
    }
  })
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
  function toggleEmail() {
    hide(!hidden)
    try {
      localStorage.setItem('postdrop-email', hidden ? 'shown' : 'hidden')
    } catch {
      // It still hides on this page when storage is blocked.
    }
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
            : '*:whitespace-nowrap in-[.narrow]:hidden max-md:hidden')
        }
      >
        <b className="text-sm font-[520]" dir="auto">
          {name}
        </b>
        {hidden ? (
          // The address itself stays off the page, not just out of focus.
          <small
            className="text-xs font-normal blur-[4px] select-none"
            role="img"
            aria-label="Email hidden"
          >
            hidden@example.com
          </small>
        ) : (
          <small className="text-xs font-normal">{user.email}</small>
        )}
      </span>
    </>
  )
  return (
    <div>
      <button
        type="button"
        className="profile w-full gap-2.5 rounded-control py-2 pr-3 pl-1.5 text-left hover:bg-soft in-[.narrow]:size-11 in-[.narrow]:flex-none in-[.narrow]:justify-center in-[.narrow]:rounded-card in-[.narrow]:p-0 max-md:size-11 max-md:justify-center max-md:p-0 short:in-[.narrow]:h-10 [&:has(~_:popover-open)]:bg-soft"
        popoverTarget="profile-menu"
        title={name}
        aria-label={name + ' · Profile'}
      >
        {who(false)}
        <SlidersHorizontal className="ml-auto text-muted in-[.narrow]:hidden max-md:hidden" />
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
                removal.current?.showModal()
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
            onClick={toggleEmail}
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
            <span className="ml-auto flex gap-0.75" aria-hidden>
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
            className="theme-menu absolute w-36 rounded-card bg-surface p-1.25 text-ink shadow-float"
            popover="auto"
            role="group"
            aria-label="Theme"
          >
            {(['light', 'dark', 'system'] as const).map((name) => (
              <button
                key={name}
                type="button"
                className={
                  item +
                  ' before:size-1.5 before:rounded-full aria-pressed:before:bg-current'
                }
                aria-pressed={theme === name}
                onClick={() => setTheme(name)}
              >
                {name[0].toUpperCase() + name.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div>
          <a className={item} href="/home">
            <House className="text-muted" />
            Home page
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
      <dialog className="review" ref={removal} aria-label="Remove photo">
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
