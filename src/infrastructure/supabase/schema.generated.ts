// Profile table projected from Supabase-generated public schema types.
// Other reads use named RPC adapters rather than direct table access.
export type DatabaseProjection = {
  public: {
    Tables: {
      profiles: {
        Row: {
          active_tournament_id: string | null;
          created_at: string;
          email: string | null;
          id: string;
          image: string | null;
          is_anonymous: boolean | null;
          name: string | null;
          nickname: string | null;
        };
        ComputedFields: never;
        Insert: {
          active_tournament_id?: string | null;
          created_at?: string;
          email?: string | null;
          id: string;
          image?: string | null;
          is_anonymous?: boolean | null;
          name?: string | null;
          nickname?: string | null;
        };
        Update: {
          active_tournament_id?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          image?: string | null;
          is_anonymous?: boolean | null;
          name?: string | null;
          nickname?: string | null;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<
      string,
      { Args: Record<string, unknown>; Returns: unknown }
    >;
  };
};
