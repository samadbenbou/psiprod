/** Passkeys (Face ID, Touch ID, Windows Hello, phone) — WebAuthn helpers for the admin sign-in. */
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

/** Not in the mobile app: its web view has no access to the passkeys of psiprod.com. */
export const passkeysSupported = () => typeof window !== "undefined" && !isNative && !!window.PublicKeyCredential && !!navigator.credentials && window.isSecureContext;

/** Is a built-in authenticator (Face ID, Touch ID, Windows Hello) available on this device? */
export async function platformAuthenticator() {
  try {
    return passkeysSupported() && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

type Json = Record<string, unknown>;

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

/** True when the person closed the system prompt (not an error worth showing). */
export const passkeyCancelled = (e: unknown) => e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "AbortError");
