import { useState } from 'react'
import { Outlet, Navigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { Header } from './Header'
import { useAuth } from '@/context/AuthContext'

export function AppShell() {
  const { isAuthenticated, authLoading } = useAuth()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  if (authLoading) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-canvas text-ink-soft">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 size={18} className="animate-spin text-brand-500" />
          <span>Loading your session…</span>
        </div>
      </div>
    )
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />

  return (
    <div className="flex h-[100dvh] overflow-x-hidden bg-canvas">
      <Sidebar mobileOpen={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenMobileMenu={() => setMobileNavOpen(true)} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
