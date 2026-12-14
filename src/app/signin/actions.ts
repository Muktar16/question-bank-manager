"use server";

import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { endSession, hashPassword, startSession, verifyPassword } from "@/lib/user-auth";

export type SigninState = { error?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Any on-site path; blocks //… protocol-relative open redirects. */
const safeNext = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : "/";
};

const slowDown = () => new Promise((r) => setTimeout(r, 600));

export async function signup(_prev: SigninState, fd: FormData): Promise<SigninState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const name = String(fd.get("name") ?? "").trim() || null;
  const password = String(fd.get("password") ?? "");

  if (!EMAIL.test(email)) return { error: "Enter a valid email address." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };

  const existing = await db.query.users.findFirst({ where: (u, { eq }) => eq(u.email, email) });
  if (existing) return { error: "That email already has an account. Sign in instead." };

  const [user] = await db
    .insert(schema.users)
    .values({ email, name, passwordHash: await hashPassword(password) })
    .returning({ id: schema.users.id });
  await startSession(user.id);
  redirect(safeNext(fd.get("next")));
}

export async function signin(_prev: SigninState, fd: FormData): Promise<SigninState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");

  const user = email
    ? await db.query.users.findFirst({ where: (u, { eq }) => eq(u.email, email) })
    : null;
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    // Same small delay as the admin login, to slow guessing down.
    await slowDown();
    return { error: "Wrong email or password." };
  }
  await startSession(user.id);
  redirect(safeNext(fd.get("next")));
}

export async function signout(): Promise<void> {
  await endSession();
  redirect("/");
}
