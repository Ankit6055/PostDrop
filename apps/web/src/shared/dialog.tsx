import { useLayoutEffect, useRef, type ReactNode } from 'react'

// The dialog has the focus at first, since the browser would give it to a button
// and highlight it. Tab goes to the first control from there.
export function openDialog(el: HTMLDialogElement | null) {
  el?.showModal()
  el?.focus()
}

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
    openDialog(el)
    el.querySelector<HTMLElement>('[data-last]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      className="review"
      aria-label={name}
      onClose={close}
    >
      {children(() => dialog.current?.close())}
    </dialog>
  )
}
