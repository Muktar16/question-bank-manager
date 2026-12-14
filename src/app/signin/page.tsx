import Link from "next/link";
import { Suspense } from "react";
import { SigninForm } from "./SigninForm";
import "../login/login.css";

export const metadata = { title: "Sign in · Question Bank" };

export default function SigninPage() {
  return (
    <div className="login-wrap">
      <div className="login-card">
        <h1>Question Bank</h1>
        <p>Sign in so your reading marks follow you to every device.</p>
        {/* useSearchParams is request data: stream it */}
        <Suspense fallback={null}>
          <SigninForm />
        </Suspense>
        <Link href="/" className="login-back">
          ← Keep reading without an account
        </Link>
      </div>
    </div>
  );
}
