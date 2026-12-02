import { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/eleven/SectionCard";
import {
  ChatModerationDialog,
  type ChatReviewTarget,
} from "@/components/eleven/ChatModerationDialog";
import { refreshChat } from "@/hooks/use-chat";
import { errorMessage } from "@/lib/errors";
import {
  chatModeration,
  type ChatReportSummary,
} from "@/services/backend/chat";

export function ChatModerationQueue({
  tournamentId,
}: {
  tournamentId: string;
}) {
  const [rows, setRows] = useState<ChatReportSummary[]>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [target, setTarget] = useState<ChatReviewTarget>();
  const reload = () => setRevision((value) => value + 1);

  useEffect(() => {
    let active = true;
    chatModeration
      .queue(tournamentId)
      .then((next) => {
        if (active) {
          setRows(next);
          setError("");
        }
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [tournamentId, revision]);

  return (
    <SectionCard title="Reportes de chat" icon={Shield}>
      <Button type="button" variant="outline" size="sm" onClick={reload}>
        Actualizar reportes
      </Button>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : !rows ? (
        <p role="status" className="mt-2">
          Cargando reportes…
        </p>
      ) : !rows.length ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Sin reportes pendientes.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.map((row) => (
            <li key={row.messageId} className="space-y-2 rounded-lg border p-3">
              <p className="font-semibold">
                {row.authorName} · {row.reportCount} reporte(s)
              </p>
              <p className="text-xs text-muted-foreground">
                {row.kind === "general"
                  ? "Sala general"
                  : row.kind === "offer"
                    ? "Negociación"
                    : "Conversación privada"}
              </p>
              <blockquote className="whitespace-pre-wrap break-words rounded bg-muted p-2 text-sm">
                {row.body}
              </blockquote>
              <p className="break-words text-sm">Último motivo: {row.reason}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setTarget({
                    kind: "moderate",
                    messageId: row.messageId,
                    canDismiss: true,
                    canMute: row.canMute,
                  })
                }
              >
                Revisar reporte
              </Button>
            </li>
          ))}
        </ul>
      )}
      {target && (
        <ChatModerationDialog
          target={target}
          tournamentId={tournamentId}
          onClose={() => setTarget(undefined)}
          onSaved={() => {
            reload();
            refreshChat();
          }}
        />
      )}
    </SectionCard>
  );
}
