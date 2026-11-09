import { useEffect, useRef } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'

import { ApprovalsLayout } from '@/approvals/components/ApprovalsLayout'
import { clearReturnTo, rememberReturnTo } from '@/approvals/lib/returnTo'
import NewSubmissionPage from '@/approvals/pages/NewSubmissionPage'
import YearEndBatchPage from '@/approvals/pages/YearEndBatchPage'
import { FullPageSpinner, useAuth } from '@/lib/auth'

/** Keeps ?revision=... when /approvals redirects to the form. */
function ToNewSubmission() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/approvals/new', search }} replace />
}

/** Everything under /approvals. Only ever loaded when the feature flag is on. */
export default function ApprovalsApp() {
  const { session, loading } = useAuth()
  const location = useLocation()
  const signedIn = !!session
  const wasSignedIn = useRef(false)

  useEffect(() => {
    if (signedIn) {
      wasSignedIn.current = true
      clearReturnTo()
    }
  }, [signedIn])

  if (loading) return <FullPageSpinner />
  if (!signedIn) {
    // Remember a deep link interrupted by signing in, but not the page someone
    // deliberately signed out from.
    if (!wasSignedIn.current) rememberReturnTo(location.pathname + location.search)
    return <Navigate to="/login" replace />
  }

  return (
    <Routes>
      <Route element={<ApprovalsLayout />}>
        <Route index element={<ToNewSubmission />} />
        <Route path="new" element={<NewSubmissionPage />} />
        <Route path="year-end" element={<YearEndBatchPage />} />
        <Route path="*" element={<ToNewSubmission />} />
      </Route>
    </Routes>
  )
}
