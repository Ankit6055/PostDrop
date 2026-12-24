import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from 'cloudflare:workers'
import { run, type Params } from './run'

export class PublishWorkflow extends WorkflowEntrypoint<
  CloudflareBindings,
  Params
> {
  run(event: WorkflowEvent<Params>, step: WorkflowStep) {
    return run(this.env, event, step)
  }
}
