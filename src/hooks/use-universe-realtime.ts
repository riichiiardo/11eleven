import { useEffect } from "react";
import {
  supabase,
  supabaseConfigError,
} from "@/infrastructure/supabase/client";
import { queryStore } from "@/services/backend/query-store";
import { refreshChat } from "./use-chat";

const reads: Record<string, string[]> = {
  draft: [
    "draft.",
    "market.",
    "tournament.state:",
    "tournament.adminOverview:",
  ],
  offer: [
    "market.",
    "draft.",
    "tournament.state:",
    "tournament.adminOverview:",
  ],
  pool: ["market.browse:", "draft.pool:", "tournament.state:", "teams."],
  matchday: ["tournament.state:", "tournament.adminOverview:"],
};

export function useUniverseRealtime(universe?: string, user?: string) {
  useEffect(() => {
    if (!universe || !user || supabaseConfigError) return;
    const events = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    function receive(event: string) {
      events.add(event);
      if (timer) return;
      timer = setTimeout(() => {
        const scopes = [
          ...new Set([...events].flatMap((name) => reads[name] ?? [])),
        ];
        if (scopes.length) {
          queryStore.invalidate(scopes);
          if (scopes.some(scope => /market|draft|squad|tournament/.test(scope))) {
            window.dispatchEvent(new Event("cycle-update"));
          }
        }
        if (events.has("chat")) refreshChat();
        if (events.has("matchday"))
          window.dispatchEvent(new Event("eleven:competition"));
        if (events.has("offer") || events.has("draft"))
          window.dispatchEvent(new Event("eleven:transfers"));
        events.clear();
        timer = undefined;
      }, 100);
    }

    function connect(topic: string, types: string[]) {
      const channel = supabase.channel(topic, { config: { private: true } });
      for (const event of types)
        channel.on("broadcast", { event }, () => receive(event));
      channel.subscribe();
      return channel;
    }

    // Delay opening until after React's immediate development effect cleanup.
    let channels: ReturnType<typeof connect>[] = [];
    const start = setTimeout(() => {
      channels = [
        connect(`eleven:universe:${universe}`, [
          "draft",
          "pool",
          "matchday",
          "chat",
        ]),
        connect(`eleven:user:${universe}:${user}`, ["offer", "chat"]),
      ];
    }, 0);
    return () => {
      clearTimeout(start);
      clearTimeout(timer);
      for (const channel of channels) void supabase.removeChannel(channel);
    };
  }, [universe, user]);
}
