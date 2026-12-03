export interface AccountProfile {
  moodleToken: string;
  hasMoodleToken: boolean;
  hasTgBotToken: boolean;
  hasTgTablonBotToken?: boolean;
  tgChatId: string;
  watcherActive: boolean;
  pollIntervalMin: number;
  lastCheckedAt: number;
  lastError: string | null;
}

export interface AccountMeResponse {
  authenticated: boolean;
  smtpEnabled?: boolean;
  requiresVerification?: boolean;
  email?: string;
  message?: string;
  user?: { id: string; username: string };
  profile?: AccountProfile;
}

async function parseJsonSafe<T>(res: Response): Promise<T> {
  const raw = await res.text();
  if (!raw.trim()) {
    throw new Error(
      "El servidor de cuentas (/api/worker) no está disponible en este entorno."
    );
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(
      `Respuesta no válida del servidor de cuentas (HTTP ${res.status}).`
    );
  }
}

export async function fetchAccountMe(): Promise<AccountMeResponse> {
  try {
    const res = await fetch("/api/worker/auth/me", { credentials: "same-origin" });
    if (!res.ok) return { authenticated: false };
    return await parseJsonSafe<AccountMeResponse>(res);
  } catch {
    return { authenticated: false };
  }
}

export async function authAccount(
  mode: "login" | "register",
  username: string,
  password: string,
  email?: string
): Promise<AccountMeResponse> {
  const res = await fetch(`/api/worker/auth/${mode}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ username, password, email }),
  });
  const data = await parseJsonSafe<AccountMeResponse & { error?: string }>(res);
  if (!res.ok) {
    throw Object.assign(new Error(data.error || `HTTP ${res.status}`), data);
  }
  return data;
}

export async function verifyEmailCode(email: string, code: string): Promise<AccountMeResponse> {
  const res = await fetch("/api/worker/auth/verify-email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ email, code }),
  });
  const data = (await res.json()) as AccountMeResponse & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function forgotPassword(email: string): Promise<string> {
  const res = await fetch("/api/worker/auth/forgot-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  const data = (await res.json()) as { message?: string; error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.message || "Código enviado.";
}

export async function resetPassword(email: string, code: string, newPassword: string): Promise<string> {
  const res = await fetch("/api/worker/auth/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, code, newPassword }),
  });
  const data = (await res.json()) as { message?: string; error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.message || "Contraseña actualizada.";
}

export async function logoutAccount(): Promise<void> {
  await fetch("/api/worker/auth/logout", {
    method: "POST",
    credentials: "same-origin",
  });
}

export async function saveAccountProfile(payload: {
  moodleToken?: string;
  tgBotToken?: string;
  tgTablonBotToken?: string;
  tgChatId?: string;
  watcherActive?: boolean;
  pollIntervalMin?: number;
}): Promise<AccountProfile> {
  const res = await fetch("/api/worker/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { ok?: boolean; profile?: AccountProfile; error?: string };
  if (!res.ok || !data.profile) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data.profile;
}
