export type PortalFeature = 'compensation_overview' | 'image_rights_approvals'
export type PortalAccess = Record<PortalFeature, boolean>

export function availablePortalHome(access: PortalAccess, approvalsEnabled: boolean): string | null {
  if (access.compensation_overview) return '/'
  if (access.image_rights_approvals && approvalsEnabled) return '/approvals'
  return null
}
