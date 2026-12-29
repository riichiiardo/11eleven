import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function ArchiveSearch({ label, value, onChange, count, total, reset }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  count: number;
  total: number;
  reset: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/30 p-3">
      <Input type="search" aria-label={label} placeholder={label} value={value}
        onChange={event => onChange(event.target.value)}
        className="min-h-11 w-full min-w-0 sm:flex-1" />
      <span role="status" className="text-sm text-muted-foreground">
        {count ? `${count} de ${total}` : "Sin coincidencias"}
      </span>
      <Button type="button" variant="outline" className="min-h-11" onClick={reset}>Limpiar filtros</Button>
    </div>
  );
}
