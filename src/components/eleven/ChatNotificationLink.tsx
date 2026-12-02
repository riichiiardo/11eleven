import { Link } from "react-router";
import { MessageCircle } from "lucide-react";
import { useChatInbox } from "@/hooks/use-chat";

/** Failure here must never interrupt dashboard navigation. Mount per user/Universe. */
export function ChatNotificationLink({
  tournamentId,
}: {
  tournamentId: string;
}) {
  const { inbox } = useChatInbox(tournamentId);
  return (
    <Link
      to="/dashboard/chat"
      aria-label={`Chat interno · ${inbox?.unread ?? 0} sin leer`}
      className="relative grid size-11 shrink-0 place-items-center rounded-lg border bg-card"
    >
      <MessageCircle className="size-5" aria-hidden="true" />
      {Boolean(inbox?.unread) && (
        <span aria-hidden="true" className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-xs text-primary-foreground">
          {inbox?.unread}
        </span>
      )}
    </Link>
  );
}
