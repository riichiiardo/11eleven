import { Link } from "react-router";
import { auditPresentation, formatDateTime } from "@/domain/display-format";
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
      {entries.map((entry) => {
        const formatted = auditPresentation(entry.action, entry.actorName, entry.detail, entry.entity);
        return (
        <li
          key={entry.id}
          className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-4"
        >
          <span className="num shrink-0 text-xs text-muted-foreground sm:w-32">
            {formatDateTime(entry.createdAt)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{formatted.title}</p>
            <p className="text-xs leading-snug text-muted-foreground">
              {formatted.detail}
            </p>
            {formatted.link && <Link className="mt-1 inline-block text-sm underline" to={formatted.link}>Ver registro</Link>}
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">
            {relativeTime(entry.createdAt, now)}
          </span>
        </li>
      ); })}
      {entries.length === 0 ? (
        <li className="p-4 text-sm text-muted-foreground">
          Todavía no hay operaciones registradas.
        </li>
      ) : null}
    </ul>
  );
}
