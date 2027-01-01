import {
  createContext,
  lazy,
  Suspense,
  use,
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import { Notice } from '../analytics/parts'
import { release } from '../shared/keep'
import { Head, page } from '../shared/page'

// Whether an upload or a post is on its way, which loading PostDrop again stops.
const Underway = createContext(false)

export const Late = ({
  underway,
  children,
}: {
  underway: boolean
  children: ReactNode
}) => (
  <Underway value={underway}>
    <Suspense fallback={null}>{children}</Suspense>
  </Underway>
)

// A view in a file of its own. `fetch` gets the file early, so that it opens at
// once. By the time it's opened an update may have removed the file, and only
// loading PostDrop again gets the new one.
export function lateView<P extends object>(
  title: string,
  load: () => Promise<ComponentType<P>>,
) {
  let there: ComponentType<P> | undefined
  const get = () => load().then((view) => (there = view))
  const Later = lazy(() =>
    get().then(
      (view) => ({ default: view }),
      () => ({ default: (() => <Missing title={title} />) as ComponentType<P> }),
    ),
  ) as unknown as ComponentType<P>
  // Stays the same while it's open, or it would start over.
  function View(props: P) {
    const [Shown] = useState(() => there ?? Later)
    return <Shown {...props} />
  }
  return Object.assign(View, {
    // Opening it asks again, and says so if that fails too.
    fetch: () => void get().catch(() => {}),
  })
}

// Without a connection, loading PostDrop again would only lose what is here.
const reachable = () =>
  fetch('/', { method: 'HEAD', cache: 'no-store' }).then(
    (r) => r.ok,
    () => false,
  )

function Missing({ title }: { title: string }) {
  const underway = use(Underway)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    if (underway) return
    let left = false
    void reachable().then((yes) => {
      if (!left && !(yes && renew(release))) setStuck(true)
    })
    return () => {
      left = true
    }
  }, [underway])
  return (
    <section className={page}>
      <Head title={title} />
      {underway ? (
        <Notice>This page opens when your upload or post is done.</Notice>
      ) : (
        stuck && (
          <Notice
            retry={async () => {
              if (!(await reachable())) return
              release()
              location.reload()
            }}
          >
            This page didn’t load. Check your connection, then try again.
          </Notice>
        )
      )}
    </section>
  )
}
