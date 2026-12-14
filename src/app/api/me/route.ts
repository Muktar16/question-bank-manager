import { currentUser } from "@/lib/user-auth";

/** Tells the browser chrome and the marks sync whether a reader is signed in. */
export async function GET() {
  const user = await currentUser();
  return Response.json(user ? { id: user.id, email: user.email, name: user.name } : null);
}
