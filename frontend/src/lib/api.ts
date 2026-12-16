export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, data: Record<string, unknown>) {
    super(String(data?.error || `HTTP ${status}`));
    this.status = status;
    this.data = data;
  }
}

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
  return data as T;
}
