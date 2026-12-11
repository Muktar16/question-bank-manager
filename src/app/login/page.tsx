import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "./LoginForm";
import "./login.css";

export const metadata = { title: "Sign in · Question Bank" };

export default function LoginPage() {
  return (
    <div className="login-wrap">
      <div className="login-card">
        <h1>Question Bank</h1>
        <p>Sign in to manage the question bank.</p>
        {/* useSearchParams is request data: stream it */}
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
        <Link href="/" className="login-back">
          ← Back to the library
        </Link>
      </div>
    </div>
  );
}
