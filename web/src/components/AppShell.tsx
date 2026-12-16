import { ChevronRight, LogOut, UserRound } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { NavLink, Outlet, useLocation } from 'react-router'
import type { User } from '@/api'
import { LogoBackground } from '@/components/LogoBackground'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { appName } from '@/lib/event'
import { navFor, pagesFor, type NavItem } from '@/lib/nav'

/** Layout for signed-in users: role-based navigation on the left, page on the right. */
export function AppShell({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const { pathname } = useLocation()
  const items = navFor(user.role)
  const current = pagesFor(user.role).find((page) => pathname.startsWith(page.path))

  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader className="flex-row items-center gap-3 px-4 py-4">
          <img src="/favicon.svg" alt="" className="size-8 shrink-0" />
          <span className="font-semibold leading-tight">{appName()}</span>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              {/* A gap between items, so the current page and a hovered one don't run together. */}
              <SidebarMenu className="gap-1.5">
                {items.map((item) =>
                  item.children ? (
                    <NavGroup key={item.path} group={item} current={current} />
                  ) : (
                    <SidebarMenuItem key={item.path}>
                      <SidebarMenuButton asChild isActive={item === current}>
                        <NavLink to={item.path}>
                          <item.icon />
                          <span>{item.label}</span>
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ),
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <div className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground">
                <UserRound className="size-4" />
                <span className="truncate">{user.username}</span>
              </div>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={onSignOut}>
                <LogOut />
                <span>Sign out</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      {/* Fixed to the window's height: the header stays put and only the page scrolls. */}
      <SidebarInset className="h-svh min-w-0 bg-muted">
        <header className="flex h-14 items-center gap-2 border-b bg-card px-4">
          <SidebarTrigger />
          <div aria-hidden className="mx-1 h-5 w-px bg-border" />
          <h1 className="text-base font-medium">{current?.label}</h1>
        </header>
        <div className="relative isolate flex min-h-0 flex-1 flex-col">
          {/* Outside the scrolling area, so the logos stay put. */}
          <LogoBackground />
          <div className="flex min-h-0 flex-1 flex-col overflow-auto p-6">
            <Outlet />
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}

/** A sidebar item that opens to show its pages; open to begin with when one of them is showing. */
function NavGroup({ group, current }: { group: NavItem; current: NavItem | undefined }) {
  const children = group.children ?? []
  const holdsCurrent = current !== undefined && children.includes(current)

  return (
    <Collapsible.Root asChild defaultOpen={holdsCurrent} className="group/collapsible">
      <SidebarMenuItem>
        <Collapsible.Trigger asChild>
          <SidebarMenuButton>
            <group.icon />
            <span>{group.label}</span>
            <ChevronRight className="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-90" />
          </SidebarMenuButton>
        </Collapsible.Trigger>
        <Collapsible.Content>
          <SidebarMenuSub className="mt-1">
            {children.map((page) => (
              <SidebarMenuSubItem key={page.path}>
                <SidebarMenuSubButton asChild isActive={page === current}>
                  <NavLink to={page.path}>
                    <page.icon />
                    <span>{page.label}</span>
                  </NavLink>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        </Collapsible.Content>
      </SidebarMenuItem>
    </Collapsible.Root>
  )
}
