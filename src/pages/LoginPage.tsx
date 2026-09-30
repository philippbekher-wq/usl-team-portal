import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Loader2, Lock, Mail } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from '@/components/ui/input-otp'
import { Label } from '@/components/ui/label'
import { FullPageSpinner, useAuth, type AuthFailure } from '@/lib/auth'

const RESEND_SECONDS = 30
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const failureMessages: Record<AuthFailure, string> = {
  invalid: "That code isn't right or has expired. Check the email and try again.",
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  unknown: 'Something went wrong. Check your connection and try again.',
}

function EmailStep({ onSent }: { onSent: (email: string) => void }) {
  const { requestCode } = useAuth()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const value = email.trim()
    if (!EMAIL_PATTERN.test(value)) {
      setError('Enter a valid email address.')
      return
    }
    setError(null)
    setPending(true)
    const result = await requestCode(value)
    setPending(false)
    if (result.ok) onSent(value)
    else setError(failureMessages[result.reason])
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-8">
      <div className="space-y-2">
        <h2 className="text-4xl font-bold">Sign in</h2>
        <p className="text-muted-foreground">
          Enter your club email and we&apos;ll send you a 6&#8209;digit sign-in code.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Work email</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="email"
            type="email"
            autoComplete="email"
            autoFocus
            placeholder="name@club.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? 'email-error' : undefined}
            className="h-12 pl-9 text-base aria-[invalid=true]:border-destructive/60"
          />
        </div>
        {error && (
          <p id="email-error" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <Button type="submit" variant="hero" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        {pending ? 'Sending code…' : 'Send code'}
        {!pending && <ArrowRight />}
      </Button>

      <p className="text-sm text-muted-foreground">
        Access is invite-only. If you need an account, contact your league administrator.
      </p>
    </form>
  )
}

function CodeStep({ email, onBack }: { email: string; onBack: () => void }) {
  const { requestCode, verifyCode } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [cooldown, setCooldown] = useState(RESEND_SECONDS)
  const inputRef = useRef<HTMLInputElement>(null)

  // The input is disabled while verifying, which drops focus; restore it so
  // the user can retype straight away after a wrong code.
  useEffect(() => {
    if (error) inputRef.current?.focus()
  }, [error])

  useEffect(() => {
    if (cooldown <= 0) return
    const id = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(id)
  }, [cooldown])

  async function verify(value: string) {
    setPending(true)
    const result = await verifyCode(email, value)
    setPending(false)
    if (result.ok) {
      const from = (location.state as { from?: string } | null)?.from ?? '/'
      navigate(from, { replace: true })
    } else {
      setError(failureMessages[result.reason])
      setCode('')
    }
  }

  async function resend() {
    setCooldown(RESEND_SECONDS)
    setError(null)
    const result = await requestCode(email)
    if (!result.ok) setError(failureMessages[result.reason])
  }

  return (
    <div className="space-y-8">
      <Button variant="ghost" size="sm" onClick={onBack} className="-ml-3">
        <ArrowLeft />
        Use a different email
      </Button>

      <div className="space-y-2">
        <h2 className="text-4xl font-bold">Check your email</h2>
        <p className="text-muted-foreground">
          We sent a 6&#8209;digit code to <span className="font-medium text-foreground">{email}</span>.
          It expires in 10 minutes.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length === 6) verify(code)
        }}
        className="space-y-6"
      >
        <div className="space-y-2">
          <Label htmlFor="otp">Sign-in code</Label>
          <InputOTP
            id="otp"
            ref={inputRef}
            maxLength={6}
            value={code}
            autoFocus
            disabled={pending}
            onChange={(value) => {
              setCode(value)
              if (error) setError(null)
            }}
            onComplete={verify}
            aria-invalid={!!error}
            aria-describedby={error ? 'otp-error' : undefined}
          >
            <InputOTPGroup>
              {[0, 1, 2].map((i) => (
                <InputOTPSlot key={i} index={i} invalid={!!error} />
              ))}
            </InputOTPGroup>
            <InputOTPSeparator />
            <InputOTPGroup>
              {[3, 4, 5].map((i) => (
                <InputOTPSlot key={i} index={i} invalid={!!error} />
              ))}
            </InputOTPGroup>
          </InputOTP>
          {error && (
            <p id="otp-error" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <Button
          type="submit"
          variant="hero"
          size="lg"
          className="w-full"
          disabled={pending || code.length < 6}
        >
          {pending ? <Loader2 className="animate-spin" /> : null}
          {pending ? 'Verifying…' : 'Verify and sign in'}
        </Button>
      </form>

      <p className="text-sm text-muted-foreground">
        Didn&apos;t get it?{' '}
        {cooldown > 0 ? (
          <span className="tabular-nums">Resend in 0:{String(cooldown).padStart(2, '0')}</span>
        ) : (
          <Button variant="link" className="h-auto p-0" onClick={resend}>
            Resend code
          </Button>
        )}
      </p>

    </div>
  )
}

export function LoginPage() {
  const { session, loading } = useAuth()
  const [email, setEmail] = useState<string | null>(null)

  if (loading) return <FullPageSpinner />
  if (session) return <Navigate to="/" replace />

  return (
    <main className="flex min-h-screen flex-col bg-background">
      <div className="flex justify-end p-8">
        <Badge variant="confidential">
          <Lock className="h-3 w-3" />
          Confidential
        </Badge>
      </div>
      <div className="flex flex-1 items-center justify-center px-12 pb-24">
        <div className="w-full max-w-md rounded-2xl border bg-card p-10 shadow-soft">
          <p className="mb-8 font-display text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            USL Team Portal
          </p>
          {email ? (
            <CodeStep email={email} onBack={() => setEmail(null)} />
          ) : (
            <EmailStep onSent={setEmail} />
          )}
        </div>
      </div>
    </main>
  )
}
