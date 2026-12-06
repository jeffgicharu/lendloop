"use client";

import { RedirectToSignIn, UserButton } from "@clerk/nextjs";
import { api } from "@convex/_generated/api";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { LogoMark } from "@/components/ui/Logo";
import { errorMessage } from "@/lib/errors";

type Me = NonNullable<ReturnType<typeof useQuery<typeof api.users.me>>>;
type Profile = { me: Me | null; ready: boolean };

const ProfileContext = createContext<Profile>({ me: null, ready: false });

/**
 * `ready` turns true once Convex has accepted the Clerk token and the user's
 * profile row exists. Pages pass "skip" to their queries until then.
 */
export function useProfile() {
  return useContext(ProfileContext);
}

/**
 * The signed-in frame. It always renders the page, so navigation paints the
 * header and page titles straight away while data streams in from Convex.
 * Access control does not live here: every Convex function checks the
 * caller's identity and role itself.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const syncProfile = useMutation(api.users.syncProfile);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated) syncProfile().catch((e) => setSyncError(errorMessage(e)));
  }, [isAuthenticated, syncProfile]);

  const profile: Profile = { me: me ?? null, ready: isAuthenticated && !!me };

  return (
    <ProfileContext.Provider value={profile}>
      {!isLoading && !isAuthenticated && <RedirectToSignIn />}
      <AppHeader />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 pt-8 pb-20 sm:px-8">
        {syncError && (
          <p role="alert" className="mb-6 rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
            We couldn&rsquo;t load your profile: {syncError}
          </p>
        )}
        {children}
      </main>
    </ProfileContext.Provider>
  );
}

type NavItem = { href: string; label: string; count?: number; urgent?: boolean };

function AppHeader() {
  const pathname = usePathname();
  const { me, ready } = useProfile();
  const counts = useQuery(api.loans.pendingCounts, ready ? {} : "skip");

  const items: NavItem[] = [
    { href: "/tools", label: "All tools" },
    { href: "/listings", label: "My listings" },
    { href: "/requests", label: "My requests", count: counts?.borrowingOverdue, urgent: true },
    { href: "/incoming", label: "Incoming", count: counts?.incomingPending },
    ...(me?.role === "admin" ? [{ href: "/admin", label: "Admin" }] : []),
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur supports-[backdrop-filter]:bg-paper/75">
      <a
        href="#main"
        className="sr-only rounded-full bg-ink px-4 py-2 text-paper focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 sm:px-8">
        <Link href="/" className="flex items-center gap-2 rounded-lg" aria-label="LendLoop home">
          <LogoMark className="size-7" />
          <span className="font-display text-lg font-bold">LendLoop</span>
        </Link>

        <nav aria-label="Main" className="order-3 -mx-2 w-full overflow-x-auto sm:order-none sm:mx-0 sm:w-auto sm:flex-1">
          <ul className="flex min-w-max gap-1 px-2 sm:px-0">
            {items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative inline-flex min-h-10 items-center gap-2 rounded-full px-3.5 text-sm font-medium transition-colors ${
                      active ? "bg-ink text-paper" : "text-ink-soft hover:bg-paper-deep hover:text-ink"
                    }`}
                  >
                    {item.label}
                    {!!item.count && (
                      <span
                        className={`grid min-w-5 place-items-center rounded-full px-1.5 text-[0.7rem] leading-5 font-semibold ${
                          item.urgent ? "bg-danger text-white" : active ? "bg-tag text-white" : "bg-tag-soft text-tag-ink"
                        }`}
                      >
                        {item.count}
                        <span className="sr-only">{item.urgent ? " overdue" : " waiting"}</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="ml-auto flex size-9 items-center sm:ml-0">
          <UserButton appearance={{ elements: { avatarBox: "size-9" } }} />
        </div>
      </div>
    </header>
  );
}
