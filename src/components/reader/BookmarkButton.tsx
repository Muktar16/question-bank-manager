"use client";

import { Icon } from "../icons";

/** Per-question bookmark toggle. Guests are sent to sign-in. */
export function BookmarkButton({
  on,
  signedIn,
  onToggle,
}: {
  on: boolean;
  signedIn: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`q-bmark${on ? " on" : ""}`}
      title={on ? "Remove bookmark" : signedIn ? "Bookmark this question" : "Sign in to bookmark"}
      aria-pressed={on}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <Icon name="bookmark" />
    </button>
  );
}
