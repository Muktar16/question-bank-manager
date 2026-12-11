import type { ReactNode } from "react";
import { Crumbs, type Crumb } from "../Crumbs";

/** Standard admin page: breadcrumbs, title, actions on the right, then content. */
export function AdminPage({
  title,
  subtitle,
  crumbs,
  actions,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  crumbs?: Crumb[];
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="page-wrap">
      <header className="page-header">
        <div>
          {crumbs && <Crumbs items={crumbs} />}
          <h1>{title}</h1>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Card({
  title,
  actions,
  children,
  flush,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  /** no body padding: for tables and lists that run edge to edge */
  flush?: boolean;
}) {
  return (
    <section className="card">
      {(title || actions) && (
        <header className="card-h">
          {title && <h2>{title}</h2>}
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className={flush ? "card-b flush" : "card-b"}>{children}</div>
    </section>
  );
}

export function PageLoading() {
  return (
    <div className="page-wrap">
      <div className="skeleton h" />
      <div className="skeleton card-sk" />
    </div>
  );
}
