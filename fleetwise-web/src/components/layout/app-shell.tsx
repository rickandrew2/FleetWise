import { useState } from 'react'
import { Activity, Car, Fuel, LayoutDashboard, MapPinned, Siren, FileStack, Menu, Settings, Wrench } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { ACCESS_RULES, hasRoleAccess } from '@/lib/access'
import { cn } from '@/lib/utils'
import { useAuth } from '@/providers/auth-provider'

const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, allowedRoles: ACCESS_RULES.dashboard },
  { to: '/vehicles', label: 'Vehicles', icon: Car, allowedRoles: ACCESS_RULES.vehicles },
  { to: '/fuel-logs', label: 'Fuel Logs', icon: Fuel, allowedRoles: ACCESS_RULES.fuelLogs },
  { to: '/routes', label: 'Routes', icon: MapPinned, allowedRoles: ACCESS_RULES.routes },
  { to: '/alerts', label: 'Alerts', icon: Siren, allowedRoles: ACCESS_RULES.alerts },
  { to: '/maintenance', label: 'Maintenance', icon: Wrench, allowedRoles: ACCESS_RULES.maintenance },
  { to: '/reports', label: 'Reports', icon: FileStack, allowedRoles: ACCESS_RULES.reports },
  { to: '/settings', label: 'Settings', icon: Settings, allowedRoles: ACCESS_RULES.settings },
]

export function AppShell() {
  const { user, logout } = useAuth()
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false)
  const visibleNavItems = navItems.filter((item) => hasRoleAccess(user?.role, item.allowedRoles))

  return (
    <div className="min-h-screen">
      <a
        href="#main-content"
        onClick={(event) => {
          event.preventDefault()
          const mainContent = document.getElementById('main-content')
          mainContent?.focus()
        }}
        className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-primary px-4 py-3 font-medium text-primary-foreground shadow-lg focus:not-sr-only focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
      >
        Skip to main content
      </a>
      <header className="border-b border-border/70 bg-white/75 backdrop-blur-md">
        <div className="mx-auto flex w-full items-center justify-between px-4 py-4 sm:w-[90%] sm:px-0 lg:w-[80%]">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-2 text-primary">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-semibold leading-tight">FleetWise</p>
              <p className="text-xs text-muted-foreground">Fuel intelligence dashboard</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Dialog open={isMobileNavOpen} onOpenChange={setIsMobileNavOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="min-h-11 min-w-11 sm:hidden"
                  aria-label="Open navigation menu"
                >
                  <Menu className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DialogTrigger>
              <DialogContent
                className="left-0 top-0 h-dvh w-72 max-w-[85vw] translate-x-0 translate-y-0 rounded-none border-y-0 border-l-0 border-r border-border/70 p-4 shadow-2xl sm:hidden"
                aria-modal="true"
              >
                <DialogTitle className="pr-10 text-base">Navigation</DialogTitle>
                <DialogDescription className="sr-only">
                  Choose a FleetWise destination. Closing the navigation returns focus to the menu button.
                </DialogDescription>
                <nav className="mt-6 flex flex-col gap-2" aria-label="Mobile navigation">
                  {visibleNavItems.map(({ to, label, icon: Icon }) => (
                    <NavLink
                      key={to}
                      to={to}
                      onClick={() => setIsMobileNavOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                          isActive ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary',
                        )
                      }
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                    </NavLink>
                  ))}
                </nav>
              </DialogContent>
            </Dialog>
            <Badge variant="secondary" className="hidden sm:inline-flex">{user?.role}</Badge>
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold">{user?.email}</p>
              <p className="text-xs text-muted-foreground">ID: {user?.userId}</p>
            </div>
            <Button variant="outline" size="sm" className="min-h-11 sm:min-h-9" onClick={logout}>
              Log out
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full gap-6 px-4 py-6 sm:w-[90%] sm:grid-cols-[220px_1fr] sm:px-0 lg:w-[80%]">
        <aside className="surface-panel hidden h-fit p-3 sm:block">
          <nav className="flex flex-col gap-2">
            {visibleNavItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn(
                    'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    isActive ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary',
                  )
                }
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>
        </aside>

        <main id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
