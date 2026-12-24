import type { WorkflowEvent, WorkflowStep } from 'cloudflare:workers'
import { begin, tick } from './jobs'
import { mode } from './accounts'

export type Params = { id: string; version: number; due: number }
// Kept apart from the workflow class, which only loads inside Workers.
export async function run(
  e: CloudflareBindings,
  event: Pick<WorkflowEvent<Params>, 'payload' | 'timestamp'>,
  step: WorkflowStep,
) {
  const { id, version, due } = event.payload
  if (due > event.timestamp.getTime())
    await step.sleepUntil('scheduled start', new Date(due))
  for (let i = 0; ; i++) {
    const ready = await step.do('claim due job' + (i ? ' ' + i : ''), () =>
      begin(e, id, version),
    )
    if (!ready) return
    if (ready === true) break
    // Woken early. Ending here would leave the job scheduled for good.
    await step.sleep('too early ' + i, ready)
  }
  for (let i = 0; ; i++) {
    const more = await step.do('advance ' + i, () => tick(e, id, version))
    if (!more) return
    await step.sleep('poll ' + i, mode(e) === 'demo' ? '1 second' : '5 seconds')
  }
}
