import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPageFrame } from "@/components/public/AuthPageFrame";

export const metadata: Metadata = { title: "Sign up" };

export default function SignUpPage() {
  return (
    <AuthPageFrame>
      <Suspense>
        <SignUp />
      </Suspense>
    </AuthPageFrame>
  );
}
