import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

export function ChatDrawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <aside
      aria-label={title}
      className="flex min-h-0 min-w-0 flex-col gap-3 rounded-lg border border-border bg-background p-4 max-[1023px]:fixed max-[1023px]:inset-x-4 max-[1023px]:bottom-0 max-[1023px]:z-30 max-[1023px]:h-[100vh] max-[1023px]:max-h-[100vh] max-[1023px]:overflow-hidden lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:w-[420px] lg:shrink-0 lg:self-start lg:overflow-y-auto"
    >
      <div className="flex justify-end">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          閉じる
        </Button>
      </div>
      {children}
    </aside>
  );
}
