import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPageFrame } from "@/components/public/AuthPageFrame";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <AuthPageFrame>
      <Suspense>
        <SignIn />
      </Suspense>
    </AuthPageFrame>
  );
}
