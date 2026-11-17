import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import { PortalContentSpinner } from '@/components/portal/PortalContentSpinner'
import { PortalLayout } from '@/components/portal/PortalLayout'
import { AuthProvider, RequireAuth } from '@/lib/auth'
import { Dashboard } from '@/pages/Dashboard'
import { LoginPage } from '@/pages/LoginPage'

// Image Rights Approvals. With the flag off this is null, so none of it ships.
const ApprovalsApp =
  import.meta.env.VITE_FEATURE_APPROVALS === 'true' ? lazy(() => import('@/approvals/ApprovalsApp')) : null

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <PortalLayout>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <RequireAuth>
                  <Dashboard />
                </RequireAuth>
              }
            />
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
    </AuthProvider>
  )
}

export default App
