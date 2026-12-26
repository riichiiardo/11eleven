export const expiredSessionMessage = "Tu sesión venció. Vuelve a iniciar sesión.";

export function accessError(cause: unknown) {
  const { status, code, message } = cause as {
    status?: number;
    code?: string;
    message?: string;
  } ?? {};
  if (status === 401 || code === "PGRST301" || /jwt expired|session expired|refresh token expired/i.test(message ?? "")) {
    return expiredSessionMessage;
  }
  if ((status && status >= 500) || code === "57014" || /HTTP 5[0-9]{2}|statement timeout/i.test(message ?? "")) {
    return "El servicio tarda en responder. Espera un momento y vuelve a intentarlo.";
  }
  if ((typeof navigator !== "undefined" && navigator.onLine === false) || /failed to fetch|networkerror|load failed|error de red/i.test(message ?? "")) {
    return "No hay conexión con el servicio. Revisa tu red y vuelve a intentarlo.";
  }
  return null;
}
