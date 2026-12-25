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

export async function api<T = unknown>(path: string, options: RequestInit & { json?: unknown } = {}): Promise<T> {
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
