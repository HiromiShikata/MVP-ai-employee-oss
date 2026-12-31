import { Input } from "@/components/ui/input";

export function TaskSearchBox({
  query,
  onChange,
}: {
  query: string;
  onChange: (query: string) => void;
}) {
  return (
    <Input
      type="search"
      aria-label="検索"
      placeholder="検索"
      className="h-11 bg-surface text-base"
      maxLength={100}
      value={query}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
