import type { AdminOverviewView } from "@/domain/appTypes";
import { relativeTime } from "@/lib/errors";
import { useNow } from "@/hooks/use-tournament";

export function AuditList({
  entries,
}: {
  entries: AdminOverviewView["activity"];
}) {
  const now = useNow(60000);
  return (
    <ul className="divide-y">
      {entries.map((entry) => (
        <li
          key={entry.id}
          className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-4"
        >
          <span className="num shrink-0 text-[11px] text-muted-foreground sm:w-32">
            {new Date(entry.createdAt).toLocaleString("es-ES", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{entry.action}</p>
            <p className="text-xs leading-snug text-muted-foreground">
              {entry.detail}
            </p>
          </div>
          <span className="shrink-0 text-[11px] text-muted-foreground">
            {entry.actorName} · {relativeTime(entry.createdAt, now)}
          </span>
        </li>
      ))}
      {entries.length === 0 ? (
        <li className="p-4 text-sm text-muted-foreground">
          Todavía no hay operaciones registradas.
        </li>
      ) : null}
    </ul>
  );
}
