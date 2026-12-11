"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Icon } from "../icons";

const LINKS = [
  { href: "/admin", label: "Question bank", icon: "grid" as const },
  { href: "/admin/unsorted", label: "Unsorted", icon: "inbox" as const, badge: true },
  { href: "/admin/upload", label: "Import", icon: "upload" as const },
];

/** Catalogue pages (subjects, topics, questions) all belong to "Question bank". */
const active = (path: string, href: string) =>
  href === "/admin"
    ? path === "/admin" || /^\/admin\/(subjects|topics|questions)\//.test(path)
    : path.startsWith(href);

export function AdminNav({ badge }: { badge?: ReactNode }) {
  const path = usePathname();
  return (
    <nav className="side-nav">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className={active(path, l.href) ? "on" : undefined}>
          <Icon name={l.icon} />
          <span>{l.label}</span>
          {l.badge && badge}
        </Link>
      ))}
    </nav>
  );
}

/** Same links without an active state: the prerendered fallback. */
export function AdminNavFallback() {
  return (
    <nav className="side-nav">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href}>
          <Icon name={l.icon} />
          <span>{l.label}</span>
        </Link>
      ))}
    </nav>
  );
}
