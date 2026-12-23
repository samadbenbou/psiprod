/** Passkeys (Face ID, Touch ID, fingerprint, Windows Hello) — WebAuthn helpers for the sign-in of the admin and of Mail / Calendar. */
import { ApiError, api } from "../lib/api";
import { isNative } from "../lib/app-mode";

const fromB64 = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out.buffer;
};

const toB64 = (buf: ArrayBuffer | null | undefined) => {
  if (!buf) return "";
  const bytes = new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Installed app too old for passkeys: MainActivity.java adds this word from the version that allows them. */
export const passkeysNeedUpdate = () => isNative && !navigator.userAgent.includes("PSIPROD-Passkeys");

export const passkeysSupported = () => typeof window !== "undefined" && !passkeysNeedUpdate() && !!window.PublicKeyCredential && !!navigator.credentials && window.isSecureContext;

/** Is a built-in authenticator (Face ID, Touch ID, Windows Hello) available on this device? */
export async function platformAuthenticator() {
  try {
    return passkeysSupported() && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

type Json = Record<string, unknown>;

/* Which passkey this device uses for each sign-in, so that the phone offers the right one straight away. */
export type SignInTo = "admin" | "mail";
const KEY = (to: SignInTo) => `psi_passkey_${to}`;
/** Was Face ID / fingerprint turned on here? */
export function passkeyHere(to: SignInTo) {
  try {
    return localStorage.getItem(KEY(to)) !== null;
  } catch {
    return false;
  }
}
function remember(to: SignInTo, id: string | null) {
  try {
    if (id === null) localStorage.removeItem(KEY(to));
    else localStorage.setItem(KEY(to), id);
  } catch {}
}

/** navigator.credentials.create() from the server's JSON options; returns the JSON the server verifies. */
export async function createPasskey(options: Json) {
  const user = options.user as { id: string; name: string; displayName: string };
  const exclude = (options.excludeCredentials as { id: string; type: "public-key"; transports?: AuthenticatorTransport[] }[]) ?? [];
  const publicKey: PublicKeyCredentialCreationOptions = {
    ...(options as object),
    challenge: fromB64(String(options.challenge)),
    user: { ...user, id: fromB64(user.id) },
    excludeCredentials: exclude.map((c) => ({ ...c, id: fromB64(c.id) })),
  } as PublicKeyCredentialCreationOptions;
  const cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelled");
  const r = cred.response as AuthenticatorAttestationResponse;
  return {
    id: cred.id,
    clientDataJSON: toB64(r.clientDataJSON),
    attestationObject: toB64(r.attestationObject),
    transports: typeof r.getTransports === "function" ? r.getTransports() : [],
  };
}

/** navigator.credentials.get() from the server's JSON options; returns the assertion JSON. */
export async function getPasskey(options: Json, signal?: AbortSignal) {
  const allow = (options.allowCredentials as { id: string; type: "public-key" }[]) ?? [];
  const publicKey: PublicKeyCredentialRequestOptions = {
    ...(options as object),
    challenge: fromB64(String(options.challenge)),
    allowCredentials: allow.map((c) => ({ ...c, id: fromB64(c.id) })),
  } as PublicKeyCredentialRequestOptions;
  const cred = (await navigator.credentials.get({ publicKey, signal })) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelled");
  const r = cred.response as AuthenticatorAssertionResponse;
  return {
    id: cred.id,
    clientDataJSON: toB64(r.clientDataJSON),
    authenticatorData: toB64(r.authenticatorData),
    signature: toB64(r.signature),
    userHandle: toB64(r.userHandle),
  };
}

const ROUTES = {
  admin: { add: "admin/account/passkeys", signIn: "auth/passkey" },
  mail: { add: "mail/passkeys", signIn: "mail/login/passkey" },
};

/** Turns Face ID / fingerprint on for the signed-in account. Must run from a click. */
export async function addPasskey<T>(to: SignInTo): Promise<T | null> {
  const o = await api<{ token: string; options: Json }>(`${ROUTES[to].add}/options`, { method: "POST" });
  try {
    const credential = await createPasskey(o.options);
    const r = await api<T>(ROUTES[to].add, { method: "POST", json: { token: o.token, credential } });
    remember(to, credential.id);
    return r;
  } catch (e) {
    // The phone already holds one for this account (synced from another device).
    if (!(e instanceof DOMException) || e.name !== "InvalidStateError") throw e;
    remember(to, "");
    return null;
  }
}

/** Signs in with Face ID / fingerprint. Must run from a click. */
export async function passkeySignIn<T>(to: SignInTo): Promise<T> {
  const o = await api<{ token: string; options: Json }>(`${ROUTES[to].signIn}/options`, { method: "POST" });
  let id = "";
  try {
    id = localStorage.getItem(KEY(to)) ?? "";
  } catch {}
  try {
    const credential = await getPasskey({ ...o.options, allowCredentials: id ? [{ type: "public-key", id }] : [] });
    const r = await api<T>(`${ROUTES[to].signIn}/verify`, { method: "POST", json: { token: o.token, credential, remember: true } });
    remember(to, credential.id);
    return r;
  } catch (e) {
    // Closed, or deleted from the phone or from the account: next time, the phone shows every passkey it has.
    if (id) remember(to, e instanceof ApiError && e.data?.error === "passkey_unknown" ? null : "");
    throw e;
  }
}

/** True when the person closed the system prompt (not an error worth showing). */
export const passkeyCancelled = (e: unknown) => e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "AbortError");
