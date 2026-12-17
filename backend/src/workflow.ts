import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from 'cloudflare:workers'
import { claim, tick } from './jobs'
import { mode } from './accounts'

type Params = { id: string; version: number; due: number }
export class PublishWorkflow extends WorkflowEntrypoint<
  CloudflareBindings,
  Params
> {
  async run(event: WorkflowEvent<Params>, step: WorkflowStep) {
    const { id, version, due } = event.payload
    if (due > event.timestamp.getTime())
      await step.sleepUntil('scheduled start', new Date(due))
    const active = await step.do('claim due job', async () => {
      if (await claim(this.env, id, version)) return true
      // A step can replay after D1 committed but before its result was recorded.
      return !!(await this.env.DB.prepare(
        "SELECT 1 FROM publish_jobs WHERE id=? AND version=? AND mode=? AND status IN ('uploading','processing')",
      )
        .bind(id, version, mode(this.env))
        .first())
    })
    if (!active) return
    for (let i = 0; ; i++) {
      const more = await step.do('advance ' + i, () =>
        tick(this.env, id, version),
      )
      if (!more) return
      await step.sleep(
        'poll ' + i,
        mode(this.env) === 'demo' ? '1 second' : '5 seconds',
      )
    }
  }
}
