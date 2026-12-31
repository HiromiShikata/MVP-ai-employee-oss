import type { ReactNode } from "react";

export function PageHeading({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="break-words text-xl font-bold md:text-[length:var(--font-size-display)]">
        {title}
      </h1>
      {children}
    </div>
  );
}
