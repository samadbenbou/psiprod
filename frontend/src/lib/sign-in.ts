import type { AdminUser } from "../admin/context";
import type { SuiteUser } from "../suite/session";
import { ApiError, api, takeCode, type Account } from "./api";
import { setMyAdmin } from "./my-admin";
import { leavePush } from "./push";

export type SignedIn = { mail: { user: SuiteUser }; admin: { user: AdminUser; features?: string[] } };
/** `code`: the token of the code to type next. `elsewhere`: only the other account is open. */
export type Step<A extends Account> = { done: SignedIn[A] } | { code: string; of: Account } | { elsewhere: Account };

const LOGIN = { mail: "mail/login", admin: "auth/login" };
const CODE = { mail: "mail/login/2fa", admin: "auth/2fa" };
const ME = { mail: "mail/me", admin: "auth/me" };
const otherOf = (a: Account): Account => (a === "mail" ? "admin" : "mail");
/** mail. and calendar.psiprod.com have no admin beside them. */
const besides = !/^(mail|calendar)\./.test(window.location.hostname);

type Answer = { user?: unknown; token?: string };

/** The account `via` is open: opens `to` with it. */
async function reach<A extends Account>(to: A, via: Account, answer: Answer): Promise<Step<A>> {
  if (via === to) return { done: answer as SignedIn[A] };
  try {
    return { done: await api<SignedIn[A]>(ME[to]) };
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
    const code = takeCode(to);
    return code ? { code, of: to } : { elsewhere: via };
  }
}

/** One sign-in screen for everything: the address and password of Mail or of the admin. */
export async function signIn<A extends Account>(to: A, email: string, password: string, remember: boolean): Promise<Step<A>> {
  const attempt = async (via: Account): Promise<Step<A>> => {
    const r = await api<Answer>(LOGIN[via], { method: "POST", json: { email, password, remember } });
    return r.token ? { code: r.token, of: via } : reach(to, via, r);
  };
  try {
    return await attempt(to);
  } catch (e) {
    if (!besides || !(e instanceof ApiError) || e.data.error !== "invalid_credentials") throw e;
    return attempt(otherOf(to)).catch((x) => {
      throw x instanceof ApiError && x.status === 401 ? e : x;
    });
  }
}

export const sendCode = async <A extends Account>(to: A, of: Account, token: string, code: string): Promise<Step<A>> => reach(to, of, await api<Answer>(CODE[of], { method: "POST", json: { token, code } }));

/** Sent to the window when a sign-out also ended the session of the other account. */
export const SIGNED_OUT = "psi-signed-out";

/** Signs out of the account, and of the other one when it belongs to the same person. */
export async function signOut(from: Account) {
  await leavePush(from).catch(() => {});
  const { both } = await api<{ both: boolean }>(`${from === "admin" ? "auth" : "mail"}/logout`, { method: "POST" });
  if (both) await leavePush(otherOf(from)).catch(() => {});
  if (both || from === "admin") setMyAdmin(null);
  window.dispatchEvent(new Event(SIGNED_OUT));
}
