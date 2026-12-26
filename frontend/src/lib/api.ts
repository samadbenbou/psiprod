export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, data: Record<string, unknown>) {
    super(String(data?.error || `HTTP ${status}`));
    this.status = status;
    this.data = data;
  }
}

/** When something was last changed in the admin on this device (see lib/site.tsx). */
export const EDITED_KEY = "psi_site_edited";

export type Account = "mail" | "admin";

/** The code asked by an account that uses two-step verification, when the session of the other one could open it. */
const codes: Partial<Record<Account, string>> = {};
/** For the sign-in screen: the ticket of the code to type, once. */
export function takeCode(to: Account) {
  const token = codes[to] ?? "";
  delete codes[to];
  return token;
}

const opening: Partial<Record<Account, Promise<boolean>>> = {};
/** One sign-in for both (api/_lib/one-login.js): opens an account with the session of the other one, when they belong to the same person. */
function openWithOther(to: Account) {
  return (opening[to] ??= api<{ token?: string }>(`${to === "admin" ? "auth" : "mail"}/continue`, { method: "POST" })
    .then(
      (r) => {
        if (r.token) codes[to] = r.token;
        return !r.token;
      },
      // Another request has just opened it.
      (e) => e instanceof ApiError && e.status === 409,
    )
    .finally(() => delete opening[to]));
}

/** The account a request needs, when the session of the other one may open it. */
const accountOf = (path: string): Account | null =>
  /^\/?(admin\/|auth\/me$)/.test(path) ? "admin" : /^\/?(mail\/(?!login|logout|continue)|calendar\/)/.test(path) ? "mail" : null;

export async function api<T = unknown>(path: string, options: RequestInit & { json?: unknown } = {}, again = true): Promise<T> {
  const { json, headers, ...rest } = options;
  const init: RequestInit = {
    credentials: "same-origin",
    ...rest,
    headers: {
      Accept: "application/json",
      "X-Requested-With": "psiprod",
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
  };
  if (json !== undefined) init.body = JSON.stringify(json);
  const res = await fetch(`/api/${path.replace(/^\//, "")}`, init);
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: "invalid_response" };
  }
  if (res.status === 401 && again) {
    const account = accountOf(path);
    if (account && (await openWithOther(account))) return api<T>(path, options, false);
  }
  if (!res.ok) throw new ApiError(res.status, data);
  if (init.method && init.method !== "GET" && /^\/?admin\//.test(path)) {
    try {
      localStorage.setItem(EDITED_KEY, String(Date.now()));
    } catch {
      /* private browsing */
    }
  }
  return data as T;
}

/** The website content is kept at the edge for up to 11 minutes. After a change in the admin, this device skips that copy (same test in index.html). */
export function siteQuery() {
  try {
    return Date.now() - Number(localStorage.getItem(EDITED_KEY)) < 15 * 60_000 ? `?fresh=${Date.now()}` : "";
  } catch {
    return "";
  }
}
