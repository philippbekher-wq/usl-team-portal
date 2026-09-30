import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { isAuthApiError, type Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'

import { supabase } from '@/lib/supabase'

// Email one-time-code auth via Supabase. The project is invite-only
// (sign-ups disabled), and codes are delivered through Resend SMTP.

export type AuthFailure = 'invalid' | 'rate_limited' | 'unknown'
type Result = { ok: true } | { ok: false; reason: AuthFailure }

type AuthContextValue = {
  session: Session | null
  loading: boolean
  requestCode: (email: string) => Promise<Result>
  verifyCode: (email: string, code: string) => Promise<Result>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function toFailure(error: unknown): AuthFailure {
  if (isAuthApiError(error)) {
    if (error.status === 429 || error.code?.startsWith('over_')) return 'rate_limited'
    if (error.code === 'otp_expired' || error.status === 403) return 'invalid'
  }
  return 'unknown'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  const requestCode = useCallback(async (email: string): Promise<Result> => {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    })
    // Uninvited emails get the same response as invited ones, so the form
    // never reveals who has an account. They simply never receive a code.
    if (!error || error.code === 'otp_disabled' || error.code === 'signup_disabled') {
      return { ok: true }
    }
    return { ok: false, reason: toFailure(error) }
  }, [])

  const verifyCode = useCallback(async (email: string, code: string): Promise<Result> => {
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
    return error ? { ok: false, reason: toFailure(error) } : { ok: true }
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    queryClient.clear()
  }, [queryClient])

  const value = useMemo(
    () => ({ session, loading, requestCode, verifyCode, signOut }),
    [session, loading, requestCode, verifyCode, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" />
    </div>
  )
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageSpinner />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return children
}
