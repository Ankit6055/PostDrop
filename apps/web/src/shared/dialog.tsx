import { useLayoutEffect, useRef, type ReactNode } from 'react'

// Opens itself, and is gone once closed. Closing it, even as another one takes
// its place, gives the focus back to what opened it.
export function Dialog({
  name,
  close,
  children,
}: {
  name: string
  close: () => void
  children: (close: () => void) => ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.querySelector<HTMLElement>('[data-last]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog ref={dialog} className="review" aria-label={name} onClose={close}>
      {children(() => dialog.current?.close())}
    </dialog>
  )
}
