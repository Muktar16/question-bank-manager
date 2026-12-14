"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Icon } from "./icons";
import { signout } from "@/app/signin/actions";

const READER_LINKS = [
  { href: "/", label: "Library" },
  { href: "/admin", label: "Admin" },
];
const isOn = (path: string, href: string) =>
  href === "/" || href === "/admin" ? path === href : path.startsWith(href);

function Nav() {
  const path = usePathname();
  const links = READER_LINKS;
  return (
    <nav className="nav">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className={isOn(path, l.href) ? "on" : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

type Me = { id: string; email: string; name: string | null };

/** "Sign in" link, or the reader's name with a sign-out button. */
function UserChip() {
  const [user, setUser] = useState<Me | null | undefined>(undefined); // undefined = loading
  const path = usePathname();
  useEffect(() => {
    fetch("/api/me", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setUser)
      .catch(() => setUser(null));
  }, []);
  if (user === undefined) return <span className="nav-auth" aria-hidden />;
  if (!user)
    return (
      <Link className="nav-auth" href={`/signin?next=${encodeURIComponent(path)}`}>
        Sign in
      </Link>
    );
  const label = user.name || user.email;
  return (
    <span className="nav-user">
      <span className="avatar" aria-hidden>
        {(label[0] ?? "?").toUpperCase()}
      </span>
      <span className="nav-user-name" title={user.email}>
        {label}
      </span>
      <form action={signout}>
        <button className="nav-auth" title="Sign out">
          Sign out
        </button>
      </form>
    </span>
  );
}

/** Dark PDF-viewer style toolbar shared by every screen. */
export function TopBar({
  fileName,
  backHref,
  onMenu,
  center,
  right,
}: {
  fileName: string;
  backHref?: string;
  onMenu?: () => void;
  center?: ReactNode;
  right?: ReactNode;
}) {

  return (
    <header className={`topbar${center ? " reader" : ""}`}>
      <div className="grp left">
        {backHref && (
          <Link className="ibtn" href={backHref} title="Back to topics" aria-label="Back to topics">
            <Icon name="back" />
          </Link>
        )}
        {onMenu && (
          <button className="ibtn hide-sm" title="Toggle thumbnails" onClick={onMenu}>
            <Icon name="menu" />
          </button>
        )}
        <span className="filename" title={fileName}>
          {fileName}
        </span>
        {/* The pathname is runtime data: stream the nav so the rest of the bar prerenders. */}
        <Suspense fallback={<nav className="nav" />}>
          <Nav />
        </Suspense>
        <Suspense fallback={<span className="nav-auth" aria-hidden />}>
          <UserChip />
        </Suspense>
      </div>
      {center && <div className="grp">{center}</div>}
      <div className="grp right">{right}</div>
    </header>
  );
}

/** A non-reader screen: toolbar + grey canvas + one auto-height white page. */
export function PaperScreen({ fileName, children }: { fileName: string; children: ReactNode }) {
  return (
    <>
      <TopBar fileName={fileName} />
      <div className="main">
        <main className="viewer">
          <section className="page auto sheet">{children}</section>
        </main>
      </div>
    </>
  );
}
