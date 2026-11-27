export type PortalFeature = 'compensation_overview' | 'image_rights_approvals' | 'admin'
export type PortalAccess = Record<PortalFeature, boolean>

export function hasPortalFeature(access: PortalAccess, feature: PortalFeature): boolean {
  return feature === 'compensation_overview' ? access.compensation_overview || access.admin : access[feature]
}

export function availablePortalHome(access: PortalAccess, approvalsEnabled: boolean): string | null {
  if (hasPortalFeature(access, 'compensation_overview')) return '/'
  if (access.image_rights_approvals && approvalsEnabled) return '/approvals'
  return null
}
