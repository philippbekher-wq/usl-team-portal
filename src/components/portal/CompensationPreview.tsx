import { useSearchParams } from 'react-router-dom'
import { Eye } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/native-select'
import { useCompensationScope } from '@/lib/compensation-scope'

export function CompensationPreview() {
  const scope = useCompensationScope()
  const [, setSearch] = useSearchParams()
  if (!scope.preview) return null

  return (
    <Card className="space-y-4 p-5 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:space-y-0 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-secondary p-2.5 text-primary"><Eye className="h-5 w-5" /></span>
        <div className="space-y-1">
          <h2 className="text-xl font-semibold">Team compensation preview</h2>
          <p className="text-sm text-muted-foreground">Choose a team to view its compensation figures and league charts.</p>
        </div>
      </div>
      <div className="w-full shrink-0 space-y-2 sm:w-64">
        <label htmlFor="preview-team" className="text-sm font-medium">Preview team</label>
        <NativeSelect id="preview-team" value={scope.teamId ?? ''} disabled={scope.teams.isPending || scope.teams.isError} onChange={event => setSearch({ team: event.target.value })}>
          {scope.teams.isPending && <option value="">Loading teams…</option>}
          {scope.teams.isError && <option value={scope.teamId ?? ''}>Unable to load teams</option>}
          {scope.teams.isSuccess && !scope.teams.data.length && <option value="">No teams available</option>}
          {scope.requested && scope.teams.isSuccess && !scope.teams.data.some(team => team.id === scope.requested) && <option value={scope.requested}>Unavailable team</option>}
          {scope.teams.data?.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
        </NativeSelect>
        {scope.teams.isError && <Button variant="link" size="sm" onClick={() => scope.teams.refetch()}>Reload teams</Button>}
      </div>
    </Card>
  )
}
