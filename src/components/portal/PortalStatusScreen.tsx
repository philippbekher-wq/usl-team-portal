import type { ReactNode } from 'react'
import { LogOut } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useAuth } from '@/lib/auth'

/** The portal's existing signed-in status layout, shared by data/access errors. */
export function PortalStatusScreen({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  const { signOut } = useAuth()
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 sm:px-12">
      <Card className="w-full max-w-md p-6 sm:p-10">
        <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
          {icon}
        </div>
        <h1 className="text-3xl font-bold">{title}</h1>
        <div className="mt-2 text-muted-foreground">{children}</div>
        <Button variant="outline" className="mt-8" onClick={signOut}>
          <LogOut />
          Sign out
        </Button>
      </Card>
    </main>
  )
}
