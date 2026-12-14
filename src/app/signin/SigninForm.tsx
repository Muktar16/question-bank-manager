"use client";

import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { signin, signup, type SigninState } from "./actions";

/** One card with two modes: returning readers sign in, new ones create an account. */
export function SigninForm() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const run = mode === "signin" ? signin : signup;
  const [state, action, pending] = useActionState<SigninState, FormData>(run, {});
  const next = useSearchParams().get("next") ?? "/";

  return (
    <>
      <form action={action} className="login-form" key={mode}>
        <input type="hidden" name="next" value={next} />
        {mode === "signup" && (
          <>
            <label htmlFor="name">Name</label>
            <input id="name" name="name" autoComplete="name" placeholder="How we greet you" />
          </>
        )}
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required autoFocus />
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "signin" ? "current-password" : "new-password"}
          required
          minLength={mode === "signup" ? 8 : undefined}
        />
        {state.error && <p className="login-err">{state.error}</p>}
        <button disabled={pending}>{pending ? (mode === "signup" ? "Creating…" : "Signing in…") : mode === "signup" ? "Create account" : "Sign in"}</button>
      </form>
      <p className="login-back" style={{ marginTop: 14 }}>
        {mode === "signin" ? (
          <>
            New here?{" "}
            <button type="button" className="linklike" onClick={() => setMode("signup")}>
              Create an account
            </button>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <button type="button" className="linklike" onClick={() => setMode("signin")}>
              Sign in
            </button>
          </>
        )}
      </p>
    </>
  );
}
