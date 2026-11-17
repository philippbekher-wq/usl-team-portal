import { OrgSidebar } from '@/approvals/components/OrgSidebar'
import { useOrganization } from '@/approvals/lib/queries'

/** The approvals form stays available if the Airtable summary cannot load. */
export default function ApprovalsSidebar() {
  const organization = useOrganization()
  return <OrgSidebar org={organization.data} />
}
