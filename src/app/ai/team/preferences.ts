import { useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'

const TEAM_MODE_STORAGE_KEY = 'open-pencil:ai:team-mode:v1'

const teamModeSchema = v.pipe(v.string(), v.parseJson(), v.boolean())

export const teamParallelMode = useLocalStorage<boolean>(TEAM_MODE_STORAGE_KEY, false, {
  serializer: {
    read: (raw: string) => {
      const parsed = v.safeParse(teamModeSchema, raw)
      return parsed.success ? parsed.output : false
    },
    write: (value: boolean) => JSON.stringify(value)
  }
})

export function setTeamParallelMode(enabled: boolean): void {
  teamParallelMode.value = enabled
}

export function buildTeamModeContext(exploreEnabled = false): string {
  if (!teamParallelMode.value) return ''
  const rules = [
    'Team Parallel Mode is enabled for this request.',
    '1. First create the top-level page skeleton Frame with empty, clearly named placeholder slot Frames (e.g. `slot-hero`, `slot-features`, `slot-pricing`, `slot-footer`) sized and positioned via Auto-Layout.',
    '2. Ensure any shared Variables (`DesignSystem` or `UIKit`) are created before dispatching workers.',
    '3. Call `dispatch_design_team` to build 2 to 4 independent slots concurrently, giving each worker its exact `slotNodeId` and a short brief.',
    '4. Once all workers finish, run `describe` on the top-level page Frame to verify visual cohesion and summarize the result.'
  ]
  // Each option is a whole page, so dispatching several at once asks for more in one step than
  // the output limit holds, and the call is cut off before it runs.
  if (exploreEnabled) {
    rules.push(
      '5. Explore Mode is on: build one option at a time. Dispatch only the slots inside a single "[Option X]" frame per call, wait for its result, then move on to the next option.'
    )
  }
  return rules.join('\n')
}
