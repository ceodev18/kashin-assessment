export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T>(method: string, url: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const data = text ? (JSON.parse(text) as { error?: { message?: string } }) : {};
  if (!response.ok) throw new ApiError(data.error?.message ?? "Request failed");
  return data as T;
}
