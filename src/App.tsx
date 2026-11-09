import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import { AuthProvider, FullPageSpinner, RequireAuth } from '@/lib/auth'
import { Dashboard } from '@/pages/Dashboard'
import { LoginPage } from '@/pages/LoginPage'

// Image Rights Approvals. With the flag off this is null, so none of it ships.
const ApprovalsApp =
  import.meta.env.VITE_FEATURE_APPROVALS === 'true' ? lazy(() => import('@/approvals/ApprovalsApp')) : null

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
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
                <Suspense fallback={<FullPageSpinner />}>
                  <ApprovalsApp />
                </Suspense>
              }
            />
          )}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
