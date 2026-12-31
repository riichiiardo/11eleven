import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Crest } from "@/components/eleven/Crest";
import { useState } from "react";
import { searchKey } from "@/lib/club-search";
import { Input } from "@/components/ui/input";
import { useNavigate, useSearchParams } from "react-router";
import { Link } from "react-router";
import { MessageCircle } from "lucide-react";
import { chatSelection, chatUrl, type ChatSelection } from "@/domain/chat";
import { useChatInbox, refreshChat } from "@/hooks/use-chat";
import { ChatRoom } from "@/components/eleven/ChatRoom";
import { Button } from "@/components/ui/button";
import { useDashboardState } from "./use-dashboard-state";

export default function ChatPage() {
  const state = useDashboardState();
  if (!state?.president || !state.tournament)
    return <p role="status">Selecciona tu club para usar el chat.</p>;
  return (
    <ChatInboxPage
      key={`${state.user.id}:${state.tournament.id}`}
      tournamentId={state.tournament.id}
    />
  );
}
function ChatInboxPage({ tournamentId }: { tournamentId: string }) {
  const navigate = useNavigate();
  const { inbox, error, loading } = useChatInbox(tournamentId);
  const [params] = useSearchParams();
  const selected = chatSelection(params);
  const same = (s: ChatSelection) =>
    s.kind === selected.kind && s.targetId === selected.targetId;
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const term = searchKey(query);
  const contacts = inbox?.contacts ?? [];
  const rooms = [
    { kind: "general" as const, title: "Sala general" },
    { kind: "bot" as const, title: "Bot 11Eleven" },
  ].map((room) => ({
    ...room,
    id: room.kind,
    targetId: null,
    unread:
      inbox?.threads.find((thread) => thread.kind === room.kind)?.unread ?? 0,
  }));
  const conversations = [
    ...rooms,
    ...(inbox?.threads ?? []).filter(
      (thread) => thread.kind === "direct" || thread.kind === "offer",
    ),
  ];
  const visible = conversations.filter((thread) => {
    if (
      kind === "unread"
        ? !thread.unread
        : kind !== "all" && thread.kind !== kind
    )
      return false;
    const contact =
      thread.kind === "direct"
        ? contacts.find((person) => person.id === thread.targetId)
        : undefined;
    return [thread.title, contact?.name, contact?.club].some((value) =>
      searchKey(value ?? "").includes(term),
    );
  });
  const matchingContacts = contacts.filter((person) =>
    [person.name, person.club].some((value) =>
      searchKey(value ?? "").includes(term),
    ),
  );
  const title =
    inbox?.threads.find(same)?.title ??
    (selected.kind === "bot"
      ? "Bot 11Eleven"
      : selected.kind === "offer"
        ? "Negociación por jugador"
        : selected.kind === "direct"
          ? (inbox?.contacts.find((c) => c.id === selected.targetId)?.name ??
            "Conversación privada")
          : "Sala general");
  const roomLink = (s: ChatSelection, label: string, unread = 0) => {
    const club = s.kind === "direct" ? contacts.find(person => person.id === s.targetId)?.club : null;
    return (
      <Link
        to={chatUrl(s)}
        className="flex min-h-11 items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm font-medium hover:bg-accent"
      >
        {club && <Crest name={club} size="sm" decorative />}
        <span className="min-w-0 flex-1 break-words">{label}</span>
        {unread > 0 && (
          <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
            {unread} sin leer
          </span>
        )}
      </Link>
    );
  };
  return (
    <div className="space-y-4">
      <header>
        <h1 className="display flex items-center gap-2 text-2xl">
          <MessageCircle aria-hidden="true" />
          Chat interno
        </h1>
        {!params.has("tipo") && (
          <p className="mt-1 text-sm text-muted-foreground">
            Elige una conversación para leer sus mensajes.
          </p>
        )}
      </header>
      {error && (
        <div
          role="alert"
          className="rounded border border-destructive/40 p-3 text-sm"
        >
          No se pudo cargar la bandeja: {error}{" "}
          <Button variant="outline" onClick={refreshChat}>
            Reintentar
          </Button>
        </div>
      )}
      {loading && <p role="status">Cargando bandeja…</p>}
      {params.has("tipo") ? (
        <div className="space-y-3">
          <Button asChild variant="outline" className="min-h-11">
            <Link to="/dashboard/chat">Volver a la bandeja</Link>
          </Button>
          <ChatRoom
            tournamentId={tournamentId}
            key={`${selected.kind}:${selected.targetId}`}
            selection={selected}
            title={title}
            presidentId={inbox?.presidentId ?? ""}
            canModerate={inbox?.canModerate}
          />
        </div>
      ) : (
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section
            aria-label="Conversaciones"
            className="min-w-0 space-y-4 rounded-xl border bg-card p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="display text-lg">Bandeja</h2>
              <span className="text-sm text-muted-foreground">
                {inbox?.unread ?? 0} sin leer
              </span>
            </div>
            <label className="grid gap-1 text-sm font-medium">
              Buscar por club, presidente o conversación
              <Input
                type="search"
                className="min-h-11"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <div
              role="group"
              aria-label="Filtrar conversaciones"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {[
                ["all", "Todas"],
                ["unread", "Sin leer"],
                ["direct", "Privadas"],
                ["offer", "Ofertas"],
              ].map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  variant={kind === value ? "default" : "outline"}
                  aria-pressed={kind === value}
                  className="min-h-11 px-1"
                  onClick={() => setKind(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
            {inbox && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p role="status" className="text-sm text-muted-foreground">
                  {visible.length
                    ? `${visible.length} de ${conversations.length} conversaciones`
                    : "Sin coincidencias"}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  disabled={!query && kind === "all"}
                  onClick={() => {
                    setQuery("");
                    setKind("all");
                  }}
                >
                  Limpiar filtros
                </Button>
              </div>
            )}
            <div className="grid max-h-[45dvh] gap-2 overflow-y-auto lg:max-h-[55dvh]">
              {visible.map((thread) => (
                <div key={thread.id} className="min-w-0">
                  {roomLink(thread, thread.title, thread.unread)}
                  {"preview" in thread && thread.preview && (
                    <p className="truncate px-2 py-1 text-xs text-muted-foreground">
                      {thread.preview}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
          <section className="min-w-0 space-y-2 rounded-xl border bg-card p-4">
            <h2 className="font-semibold">Nueva conversación privada</h2>
            <label htmlFor="chat-contact" className="block text-sm">
              Club y presidente
            </label>
            <Select
              value=""
              disabled={!matchingContacts.length}
              onValueChange={targetId => navigate(chatUrl({ kind: "direct", targetId }))}
            >
              <SelectTrigger id="chat-contact" className="min-h-11 w-full min-w-0">
                <SelectValue placeholder="Seleccionar presidente" />
              </SelectTrigger>
              <SelectContent>
                {matchingContacts.map(person => (
                  <SelectItem key={person.id} value={person.id}>
                    <span className="flex min-w-0 items-center gap-2">
                      {person.club && <Crest name={person.club} size="sm" decorative />}
                      <span className="min-w-0 break-words">{person.club} · {person.name}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {matchingContacts.length} de {contacts.length} contactos · Usa el
              buscador de la bandeja para filtrar por club o presidente.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
