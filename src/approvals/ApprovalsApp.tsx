import { useEffect, useRef } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'

import { ApprovalsLayout } from '@/approvals/components/ApprovalsLayout'
import { clearReturnTo, rememberReturnTo } from '@/approvals/lib/returnTo'
import NewSubmissionPage from '@/approvals/pages/NewSubmissionPage'
import YearEndBatchPage from '@/approvals/pages/YearEndBatchPage'
import SubmissionsPage from '@/approvals/pages/SubmissionsPage'
import SubmissionDetailPage from '@/approvals/pages/SubmissionDetailPage'
import { FullPageSpinner, useAuth } from '@/lib/auth'
import { RequirePortalAccess } from '@/lib/portal-access'

/** Keeps ?revision=... when /approvals redirects to the form. */
function ApprovalsIndex() {
  const { search } = useLocation()
  return new URLSearchParams(search).has('revision') ? <Navigate to={{ pathname: '/approvals/new', search }} replace /> : <SubmissionsPage />
}

/** Everything under /approvals. Only ever loaded when the feature flag is on. */
export default function ApprovalsApp() {
  const { session, loading } = useAuth()
  const location = useLocation()
  const signedIn = !!session
  const wasSignedIn = useRef(false)
  const here = location.pathname + location.search

  // Remember a deep link interrupted by signing in, but not the page someone
  // deliberately signed out from.
  useEffect(() => {
    if (loading) return
    if (signedIn) {
      wasSignedIn.current = true
      clearReturnTo()
    } else if (!wasSignedIn.current) {
      rememberReturnTo(here)
    }
  }, [loading, signedIn, here])

  if (loading) return <FullPageSpinner />
  if (!signedIn) return <Navigate to="/login" replace />

  return (
    <RequirePortalAccess feature="image_rights_approvals">
      <Routes>
        <Route element={<ApprovalsLayout />}>
          <Route index element={<ApprovalsIndex />} />
          <Route path="new" element={<NewSubmissionPage />} />
          <Route path="year-end" element={<YearEndBatchPage />} />
          <Route path="submissions/:id" element={<SubmissionDetailPage />} />
          <Route path="batches/:id" element={<SubmissionDetailPage kind="year_end" />} />
          <Route path="*" element={<Navigate to="/approvals" replace />} />
        </Route>
      </Routes>
    </RequirePortalAccess>
  )
}
