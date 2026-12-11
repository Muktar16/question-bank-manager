import Link from "next/link";
import { Suspense } from "react";
import { count, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminNav, AdminNavFallback } from "@/components/admin/AdminNav";
import { Icon } from "@/components/icons";
import { logout } from "../login/actions";
import "./admin.css";

async function UnsortedBadge() {
  const [{ n }] = await db.select({ n: count() }).from(schema.questions).where(isNull(schema.questions.topicId));
  return n > 0 ? <span className="badge warn">{n}</span> : null;
}

async function Nav() {
  return <AdminNav badge={await UnsortedBadge()} />;
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="admin">
      <aside className="admin-side">
        <Link href="/admin" className="brand">
          <span className="logo">
            <Icon name="book" />
          </span>
          <span>
            <b>Question Bank</b>
            <small>Admin</small>
          </span>
        </Link>
        <Suspense fallback={<AdminNavFallback />}>
          <Nav />
        </Suspense>
        <div className="side-foot-group">
          <Link href="/" className="side-foot" target="_blank">
            <Icon name="external" />
            <span>View site</span>
          </Link>
          <form action={logout}>
            <button className="side-foot">
              <Icon name="back" />
              <span>Sign out</span>
            </button>
          </form>
        </div>
      </aside>
      <div className="admin-main">{children}</div>
    </div>
  );
}
