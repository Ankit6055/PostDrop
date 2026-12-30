import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectItemIcon,
  SelectItemIndicator,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select'
import { Check, ChevronDown, UsersRound } from 'lucide-react'
import { Fragment, type ReactNode } from 'react'
import type { Platform } from '../accounts/accounts'
import { platformName, platforms } from '../compose/draft'
import { PlatformIcon } from './brand'
import { field } from './page'

type Option = { value: string; label: string; icon?: ReactNode }
type Group = { name?: string; options: Option[] }

// An account's name, with its handle in the background.
export function Name({ children }: { children: string }) {
  const [, name, handle] = /^(.+) (@\S+)$/.exec(children) ?? []
  if (!handle) return <bdi>{children}</bdi>
  return (
    <>
      <bdi>{name}</bdi> <bdi className="font-[420] text-muted">{handle}</bdi>
    </>
  )
}

// One choice from a list that opens. A line separates its groups.
export function Choice({
  label,
  titled = false,
  groups,
  value,
  choose,
  placeholder,
  align = 'start',
  className = 'w-full',
}: {
  label: string
  // Shows the label above the field.
  titled?: boolean
  groups: Group[]
  value?: string
  choose: (value: string) => void
  placeholder?: string
  align?: 'start' | 'end'
  className?: string
}) {
  const options = groups.flatMap((g) => g.options)
  const chosen = options.find((o) => o.value === value)
  const select = (
    <Select
      items={options.map((o) => ({ value: o.value, label: o.label }))}
      value={chosen?.value ?? null}
      onValueChange={(next) => next !== null && choose(next)}
      placeholder={placeholder}
    >
      {titled && (
        <SelectLabel className="text-[length:inherit] font-[520] text-ink">
          {label}
        </SelectLabel>
      )}
      <SelectTrigger
        aria-label={titled ? undefined : label}
        className={
          'group h-auto min-h-9 min-w-0 justify-start gap-2 rounded-control border-line bg-control px-2.75 py-1.75 text-sm leading-[1.45] font-[480] text-ink hover:bg-linear-to-r hover:from-soft hover:to-soft data-open:bg-linear-to-r data-open:from-soft data-open:to-soft max-md:min-h-10.5 max-md:text-base ' +
          className
        }
      >
        {chosen?.icon}
        <SelectValue className="min-w-0 flex-1 truncate text-start data-placeholder:text-muted" />
        <ChevronDown className="text-muted transition-transform group-data-open:rotate-180" />
      </SelectTrigger>
      <SelectContent
        align={align}
        sideOffset={6}
        collisionPadding={12}
        className="max-w-[min(360px,calc(100vw-24px))] min-w-[max(var(--anchor-width),160px)] origin-(--transform-origin) rounded-card border-0 bg-surface p-1.25 text-sm text-ink shadow-float transition-[opacity,scale] duration-120 ease-out data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0"
      >
        {groups.map((group, i) => (
          <Fragment key={group.name ?? i}>
            {i > 0 && <SelectSeparator className="-mx-1.25 my-1.25 h-px bg-line" />}
            <SelectGroup aria-label={group.name}>
              {group.options.map((o) => (
                <SelectItem
                  key={o.value}
                  value={o.value}
                  label={o.label}
                  className="min-h-8.5 cursor-pointer gap-2.5 rounded-lg px-2.25 py-1.5 leading-[1.4] font-[450] data-highlighted:bg-soft data-selected:font-[550] focus-visible:-outline-offset-2 in-data-[modality=pointer]:outline-none pointer-coarse:min-h-11"
                >
                  {o.icon && <SelectItemIcon>{o.icon}</SelectItemIcon>}
                  <span className="min-w-0 wrap-anywhere">
                    <Name>{o.label}</Name>
                  </span>
                  <SelectItemIndicator className="ml-auto pl-3">
                    <Check />
                  </SelectItemIndicator>
                </SelectItem>
              ))}
            </SelectGroup>
          </Fragment>
        ))}
      </SelectContent>
    </Select>
  )
  // Not a label element: pressing an option inside one would open it again.
  return titled ? <div className={field}>{select}</div> : select
}

// All accounts or one of them, grouped by platform.
export function AccountChoice({
  accounts,
  some,
  ...rest
}: {
  // Whether these are only the ones that were chosen in the sidebar.
  some?: boolean
  accounts: { value: string; label: string; provider: Platform }[]
  label: string
  value: string
  choose: (value: string) => void
  className?: string
}) {
  const all = {
    value: '',
    label: some ? 'All in view' : 'All accounts',
    icon: (
      <span className="grid size-5 flex-none place-items-center text-muted">
        <UsersRound />
      </span>
    ),
  }
  const mine = platforms.map((p) => ({
    name: platformName[p],
    options: accounts
      .filter((a) => a.provider === p)
      .map((a) => ({ ...a, icon: <PlatformIcon name={p} /> })),
  }))
  return (
    <Choice
      {...rest}
      align="end"
      groups={[{ options: [all] }, ...mine.filter((g) => g.options.length)]}
    />
  )
}
