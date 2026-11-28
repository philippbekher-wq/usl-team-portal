import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import { PortalContentSpinner } from '@/components/portal/PortalContentSpinner'
import { PortalLayout } from '@/components/portal/PortalLayout'
import { AuthProvider, RequireAuth } from '@/lib/auth'
import { PortalAccessProvider, RequirePortalAccess } from '@/lib/portal-access'
import { Dashboard } from '@/pages/Dashboard'
import { LoginPage } from '@/pages/LoginPage'

// Image Rights Approvals. With the flag off this is null, so none of it ships.
const ApprovalsApp =
  import.meta.env.VITE_FEATURE_APPROVALS === 'true' ? lazy(() => import('@/approvals/ApprovalsApp')) : null
const UsersPage = lazy(() => import('@/pages/UsersPage'))
const LeagueUsersPage = lazy(() => import('@/pages/LeagueUsersPage'))

function App() {
  return (
    <AuthProvider>
      <PortalAccessProvider>
        <BrowserRouter>
          <PortalLayout>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/"
                element={
                  <RequireAuth>
                    <RequirePortalAccess feature="compensation_overview">
                      <Dashboard />
                    </RequirePortalAccess>
                  </RequireAuth>
                }
              />
              <Route path="/users" element={
                <RequireAuth>
                  <RequirePortalAccess feature="admin">
                    <Suspense fallback={<PortalContentSpinner />}><UsersPage /></Suspense>
                  </RequirePortalAccess>
                </RequireAuth>
              } />
              <Route path="/league-users" element={
                <RequireAuth>
                  <RequirePortalAccess feature="admin">
                    <Suspense fallback={<PortalContentSpinner />}><LeagueUsersPage /></Suspense>
                  </RequirePortalAccess>
                </RequireAuth>
              } />
              {ApprovalsApp && (
                <Route
                  path="/approvals/*"
                  element={
                    <Suspense fallback={<PortalContentSpinner />}>
                      <ApprovalsApp />
                    </Suspense>
                  }
                />
              )}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </PortalLayout>
        </BrowserRouter>
      </PortalAccessProvider>
    </AuthProvider>
  )
}

export default App
