import type { useDirectory } from "./use-directory";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export function DirectoryFilters<T>({ directory, search, label, options, displayOption }: {
  directory: ReturnType<typeof useDirectory<T>>;
  search: string;
  label: string;
  options: string[];
  displayOption?: (value: string) => string;
}) {
  const { rows, total, query, setQuery, filter, setFilter, reset } = directory;
  return (
    <div className="grid min-w-0 grid-cols-1 items-end gap-3 border-b bg-muted/30 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]">
      <label className="grid min-w-0 gap-1 text-sm font-medium">
        {search}
        <Input type="search" className="min-h-11 min-w-0 bg-background" value={query}
          onChange={event => setQuery(event.target.value)} />
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-medium">
        {label}
        <select className="min-h-11 min-w-0 rounded-md border bg-background px-2" value={filter}
          onChange={event => setFilter(event.target.value)}>
          <option value="">Todos</option>
          {options.map(option => <option key={option} value={option}>{displayOption?.(option) ?? option}</option>)}
        </select>
      </label>
      <span role="status" className="self-center text-sm tabular-nums">
        {rows.length || !total ? `${rows.length} de ${total}` : "Sin coincidencias"}
      </span>
      <Button type="button" variant="outline" className="min-h-11" disabled={!filter && !query} onClick={reset}>
        Limpiar filtros
      </Button>
    </div>
  );
}

export const directoryTable = "max-md:block max-md:[&_thead]:sr-only max-md:[&_tbody]:block max-md:[&_tbody_tr]:grid max-md:[&_tbody_tr]:grid-cols-2 max-md:[&_tbody_tr]:gap-2 max-md:[&_tbody_tr]:p-3 max-md:[&_td]:min-w-0 max-md:[&_td]:whitespace-normal max-md:[&_td]:break-words max-md:[&_td]:p-1 max-md:[&_td]:text-left max-md:[&_td[data-label]]:before:block max-md:[&_td[data-label]]:before:text-xs max-md:[&_td[data-label]]:before:text-muted-foreground max-md:[&_td[data-label]]:before:content-[attr(data-label)]";
