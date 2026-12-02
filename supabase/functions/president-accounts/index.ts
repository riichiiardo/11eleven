import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { accountHandler, type AccountGateway } from "./handler.ts";
declare const Deno: {
  env: { get: (name: string) => string | undefined };
  serve: (handler: (req: Request) => Promise<Response>) => void;
};
const url = Deno.env.get("SUPABASE_URL");
const publishable = Deno.env.get("SUPABASE_ANON_KEY");
const callback = "https://riichiiardo.github.io/11eleven/auth";
const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !secret) throw Error("Servicio de cuentas no configurado.");
const admin = createClient(url, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const gateway: AccountGateway = {
  async authenticate(token) {
    const { data, error } = await admin.auth.getUser(token);
    return error ? null : (data.user?.id ?? null);
  },
  async authorize(actor, tournament, target) {
    const { error } = await admin.rpc("president_account_authorize", {
      p_actor: actor,
      p_tournament: tournament,
      p_target: target ?? null,
    });
    if (error) throw Error("Acceso denegado.");
  },
  async create(email, password) {
    const { data, error } = password
      ? await admin.auth.admin.createUser({
        email, password, email_confirm: true,
        app_metadata: { password_rotation_required: true },
      })
      : await admin.auth.admin.inviteUserByEmail(email, { redirectTo: callback });
    if (!password && !error && data.user) {
      const flagged = await admin.auth.admin.updateUserById(data.user.id, {
        app_metadata: { password_rotation_required: true },
      });
      if (flagged.error) {
        await admin.auth.admin.deleteUser(data.user.id);
        return { data: null, error: flagged.error };
      }
    }
    return { data: data.user ? { id: data.user.id } : null, error };
  },
  async update(id, email, password) {
    const { data, error } = await admin.auth.admin.updateUserById(id, {
      email,
      email_confirm: true,
      ...(password ? { password, app_metadata: { password_rotation_required: true } } : {}),
    });
    return { data: data.user ? { id: data.user.id } : null, error };
  },
  async complete(actor, tournament, target, action, passwordChanged) {
    const { error } = await admin.rpc("president_account_complete", {
      p_actor: actor,
      p_tournament: tournament,
      p_target: target,
      p_action: action,
      p_password_changed: passwordChanged,
    });
    if (error) throw Error("No se pudo completar la operación.");
  },
  async rotate(token, password) {
    if (!publishable || !url) throw Error("Servicio de cuentas no configurado.");
    const { data, error } = await admin.auth.getUser(token);
    const user = data.user;
    if (error || !user || user.app_metadata.password_rotation_required !== true) return false;
    const updated = await fetch(`${url}/auth/v1/user`, {
      method: "PUT",
      headers: { apikey: publishable, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!updated.ok) return false;
    const cleared = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { password_rotation_required: false },
    });
    if (cleared.error) throw Error("No se pudo finalizar el cambio.");
    return true;
  },
  async rollbackNew(id) {
    const { error } = await admin.auth.admin.deleteUser(id);
    return !error;
  },
};
Deno.serve(accountHandler(gateway));
