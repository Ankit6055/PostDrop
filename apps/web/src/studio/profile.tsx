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

function Avatar({ name, photo }: { name: string; photo?: string | null }) {
  const [broken, fail] = useState<string>()
  return (
    <i className="avatar" aria-hidden>
      {photo && photo !== broken ? (
        <img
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
  const who = (
    <>
      <Avatar name={name} photo={photo} />
      <span className="person">
        <b dir="auto">{name}</b>
        {hidden ? (
          // The address itself stays off the page, not just out of focus.
          <small className="concealed" role="img" aria-label="Email hidden">
            hidden@example.com
          </small>
        ) : (
          <small>{user.email}</small>
        )}
      </span>
    </>
  )
  return (
    <div className="side-foot">
      <button
        type="button"
        className="profile"
        popoverTarget="profile-menu"
        title={name}
        aria-label={name + ' · Profile'}
      >
        {who}
        <SlidersHorizontal />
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
        className="profile-menu"
        popover="auto"
        role="group"
        aria-label="Profile"
      >
        <div className="identity">{who}</div>
        <div>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              close()
              file.current?.click()
            }}
          >
            <Image />
            {photo ? 'Change photo' : 'Add photo'}
          </button>
          {photo && (
            <button type="button" disabled={saving} onClick={() => save()}>
              <Trash2 />
              Remove photo
            </button>
          )}
          <button type="button" aria-pressed={hidden} onClick={toggleEmail}>
            <EyeOff />
            Hide email
            {hidden && <Check className="end" />}
          </button>
          <a
            href="#account"
            aria-current={current ? 'page' : undefined}
            onClick={close}
          >
            <UserRound />
            Your account
          </a>
        </div>
        <div
          onPointerEnter={(e) => hover(e, true)}
          onPointerLeave={(e) => hover(e, false)}
        >
          <button
            type="button"
            className="theme-row"
            popoverTarget="theme-menu"
            popoverTargetAction="show"
            aria-label="Theme"
            aria-keyshortcuts={mac ? 'Shift+Meta+L' : 'Control+Shift+L'}
          >
            <Monitor />
            Theme
            <span className="keys" aria-hidden>
              {(mac ? ['⇧', '⌘', 'L'] : ['Ctrl', 'Shift', 'L']).map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </span>
            <ChevronRight />
          </button>
          <div
            ref={themes}
            id="theme-menu"
            className="theme-menu"
            popover="auto"
            role="group"
            aria-label="Theme"
          >
            {(['light', 'dark', 'system'] as const).map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={theme === name}
                onClick={() => setTheme(name)}
              >
                {name[0].toUpperCase() + name.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div>
          <a href="/home">
            <House />
            Home page
          </a>
        </div>
        <div>
          <button
            type="button"
            disabled={leaving}
            onClick={() => {
              close()
              signOut()
            }}
          >
            <LogOut />
            {leaving ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </div>
    </div>
  )
}
