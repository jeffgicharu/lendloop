"use client";

import { SignInButton } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated } from "convex/react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";

/** The landing page's main call to action. Signed-in visitors go straight to the board. */
export function PrimaryAuthAction() {
  return (
    <>
      <AuthLoading>
        <span className={buttonClasses("primary", "md", "pointer-events-none opacity-70")}>Sign in to lend or borrow</span>
      </AuthLoading>
      <Unauthenticated>
        <SignInButton mode="modal" forceRedirectUrl="/tools" signUpForceRedirectUrl="/tools">
          <button type="button" className={buttonClasses("primary", "md", "px-6")}>
            Sign in to lend or borrow
            <Arrow />
          </button>
        </SignInButton>
      </Unauthenticated>
      <Authenticated>
        <Link href="/tools" className={buttonClasses("primary", "md", "px-6")}>
          Go to the board
          <Arrow />
        </Link>
      </Authenticated>
    </>
  );
}

export function HeaderAuthAction() {
  return (
    <>
      <Unauthenticated>
        <SignInButton mode="modal" forceRedirectUrl="/tools" signUpForceRedirectUrl="/tools">
          <button type="button" className={buttonClasses("secondary", "sm")}>
            Sign in
          </button>
        </SignInButton>
      </Unauthenticated>
      <Authenticated>
        <Link href="/tools" className={buttonClasses("secondary", "sm")}>
          Open the board
        </Link>
      </Authenticated>
    </>
  );
}

function Arrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 10h11M11 5l5 5-5 5" />
    </svg>
  );
}
