import type { User } from "../lib/saved.ts";

/** The user's avatar from their sign-in provider, or their initial while it loads or when they have none. */
export function Avatar({ user, size }: { user: User; size: number }) {
  return (
    <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-s3 text-[11px] font-semibold text-fg2 shadow-[inset_0_0_0_1px_var(--color-line2)]" style={{ width: size, height: size }}>
      {user.name.slice(0, 1).toUpperCase()}
      {user.image && <img src={user.image} alt="" className="absolute inset-0 size-full object-cover" />}
    </span>
  );
}
