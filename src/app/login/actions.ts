"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, SESSION_DAYS, authMode, checkPassword, sessionToken } from "@/lib/auth";

export type LoginState = { error?: string };

/** Only allow redirects back into the admin area. */
const safeNext = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/admin") && !s.startsWith("//") ? s : "/admin";
};

export async function login(_prev: LoginState, fd: FormData): Promise<LoginState> {
  if (authMode() === "locked") {
    return { error: "Admin sign-in is disabled: ADMIN_PASSWORD is not set on the server." };
  }
  if (!(await checkPassword(String(fd.get("password") ?? "")))) {
    // Slow down guessing a little.
    await new Promise((r) => setTimeout(r, 600));
    return { error: "Wrong password." };
  }
  (await cookies()).set(ADMIN_COOKIE, await sessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  redirect(safeNext(fd.get("next")));
}

export async function logout(): Promise<void> {
  (await cookies()).delete(ADMIN_COOKIE);
  redirect("/login");
}
