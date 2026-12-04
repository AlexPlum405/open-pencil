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

export function buildTeamModeContext(): string {
  if (!teamParallelMode.value) return ''
  return [
    'Team Parallel Mode is enabled for this request.',
    '1. First create the top-level page skeleton Frame with empty, clearly named placeholder slot Frames (e.g. `slot-hero`, `slot-features`, `slot-pricing`, `slot-footer`) sized and positioned via Auto-Layout.',
    '2. Ensure any shared Variables (`DesignSystem` or `UIKit`) are created before dispatching workers.',
    '3. Call `dispatch_design_team` to build 2 to 4 independent slots concurrently, giving each worker its exact `slotNodeId` and detailed brief.',
    '4. Once all workers finish, run `describe` on the top-level page Frame to verify visual cohesion and summarize the result.'
  ].join('\n')
}
