'use client';

import {
  HandCoinsIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  ScrollTextIcon,
  UserCheckIcon,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

import { useAuth, type Analyst } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toUserMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';

const NAV_ITEMS: readonly { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/dashboard', label: 'Visão geral', icon: LayoutDashboardIcon },
  { href: '/kyc', label: 'Abertura de conta', icon: UserCheckIcon },
  { href: '/credito', label: 'Mesa de crédito', icon: HandCoinsIcon },
  { href: '/auditoria', label: 'Auditoria', icon: ScrollTextIcon },
];

export function AppShell({ analyst, children }: { analyst: Analyst; children: ReactNode }) {
  const pathname = usePathname();
  const { signOut } = useAuth();

  const onSignOut = () => {
    signOut().catch((err: unknown) => toast.error(toUserMessage(err)));
  };

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col gap-6 bg-sidebar p-4 text-sidebar-foreground md:sticky md:top-0 md:h-screen md:w-60">
        <div className="flex items-center gap-2 px-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <LandmarkIcon className="size-4" aria-hidden />
          </span>
          <span className="font-semibold">NexPay Backoffice</span>
        </div>

        <nav aria-label="Navegação principal" className="flex gap-1 overflow-x-auto md:flex-col">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-md px-3 py-2 text-sm whitespace-nowrap transition-colors',
                  active
                    ? 'bg-white/12 font-medium text-white'
                    : 'text-sidebar-foreground/75 hover:bg-white/8',
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto hidden flex-col gap-3 border-t border-white/10 pt-4 md:flex">
          <div className="flex flex-col gap-1 px-2">
            <span className="text-xs text-sidebar-foreground/60">Analista</span>
            <span className="truncate text-sm font-medium" title={analyst.label}>
              {analyst.label}
            </span>
            {analyst.isDemo ? (
              <Badge variant="warning" className="mt-1">
                Modo demonstração
              </Badge>
            ) : null}
          </div>
          <Button
            variant="ghost"
            className="justify-start text-sidebar-foreground hover:bg-white/8 hover:text-white"
            onClick={onSignOut}
          >
            <LogOutIcon aria-hidden /> Sair
          </Button>
        </div>
      </aside>

      <main className="flex-1 overflow-x-hidden p-4 md:p-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}
