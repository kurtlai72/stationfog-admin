// Signing in and talking to the server. Supabase Auth keeps the password and
// the second factor; this page only holds the session it hands back.
const meta = (name) => document.querySelector(`meta[name="stationfog-${name}"]`).content;
export const env = meta("env");
const base = meta("api");
const key = meta("key");
const slot = `stationfog-admin-${env}`;
/** Sign in again after this long, even on the same device. */
const longest = 7 * 86400_000;

export class Problem extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

let session = JSON.parse(localStorage.getItem(slot) ?? "null");
if (session && Date.now() - session.since > longest) forget();

function keep(reply, since = Date.now()) {
  session = {
    access: reply.access_token,
    refresh: reply.refresh_token,
    until: Date.now() + reply.expires_in * 1000,
    since,
  };
  localStorage.setItem(slot, JSON.stringify(session));
}
function forget() {
  session = null;
  localStorage.removeItem(slot);
}
export const signedIn = () => session !== null;

async function send(path, { method = "POST", body, token } = {}) {
  let response;
  try {
    response = await fetch(base + path, {
      method,
      headers: {
        apikey: key,
        "Content-Type": "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Problem("offline", "連不上伺服器，請檢查網路");
  }
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Problem(
      reply.error_code ?? reply.error ?? String(response.status),
      reply.message ?? reply.msg ?? `伺服器回應 ${response.status}`,
    );
  }
  return reply;
}

const authWords = {
  invalid_credentials: "Email 或密碼不對",
  email_not_confirmed: "這個帳號還沒確認 Email",
  mfa_verification_failed: "驗證碼不對，請看最新的 6 碼",
  mfa_challenge_expired: "驗證碼過期了，請再試一次",
  over_request_rate_limit: "試太多次了，請等幾分鐘",
};
async function auth(path, options) {
  try {
    return await send(`/auth/v1${path}`, options);
  } catch (cause) {
    if (authWords[cause.code]) cause.message = authWords[cause.code];
    throw cause;
  }
}

export async function password(email, secret) {
  keep(await auth("/token?grant_type=password", { body: { email, password: secret } }));
}

/** The authenticator already set up, or a new one with its picture to scan. */
export async function secondFactor() {
  const user = await auth("/user", { method: "GET", token: session.access });
  const factors = (user.factors ?? []).filter((f) => f.factor_type === "totp");
  const ready = factors.find((f) => f.status === "verified");
  if (ready) return { id: ready.id };
  // Left over from a setup that was never finished.
  for (const { id } of factors) {
    await auth(`/factors/${id}`, { method: "DELETE", token: session.access });
  }
  const made = await auth("/factors", {
    token: session.access,
    body: { factor_type: "totp", friendly_name: "後台", issuer: env === "live" ? "站滿台灣後台" : "站滿台灣後台（測試）" },
  });
  return { id: made.id, picture: made.totp.qr_code, secret: made.totp.secret, link: made.totp.uri };
}

export async function verify(factor, code) {
  const { id } = await auth(`/factors/${factor}/challenge`, { token: session.access, body: {} });
  keep(await auth(`/factors/${factor}/verify`, { token: session.access, body: { challenge_id: id, code } }));
}

export async function signOut() {
  const token = session?.access;
  forget();
  if (token) await send("/auth/v1/logout?scope=local", { token }).catch(() => {});
}

let refreshing;
async function token() {
  if (!session) throw new Problem("unauthorized", "請重新登入");
  if (session.until - Date.now() > 60_000) return session.access;
  refreshing ??= (async () => {
    // Another tab may have renewed it; an old refresh token works only once.
    const saved = JSON.parse(localStorage.getItem(slot) ?? "null");
    if (saved && saved.until - Date.now() > 60_000) {
      session = saved;
      return;
    }
    try {
      keep(await auth("/token?grant_type=refresh_token", { body: { refresh_token: session.refresh } }), session.since);
    } catch (cause) {
      if (cause.code === "offline") throw cause;
      forget();
      throw new Problem("unauthorized", "登入過期了，請重新登入");
    }
  })().finally(() => refreshing = undefined);
  await refreshing;
  return session.access;
}

export async function read(op, input) {
  return await send("/functions/v1/admin", { token: await token(), body: { op, ...input } });
}
/** Sends a change. After a lost reply it is sent once more with the same id. */
export async function write(op, input) {
  const body = { op, request_id: crypto.randomUUID(), ...input };
  try {
    return await send("/functions/v1/admin", { token: await token(), body });
  } catch (cause) {
    if (cause.code !== "offline") throw cause;
    return await send("/functions/v1/admin", { token: await token(), body });
  }
}
