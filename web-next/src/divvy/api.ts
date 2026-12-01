export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/divvy${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    });
  } catch {
    throw new Error('Cannot reach the Divvy API. Make sure the server is running on port 4110.');
  }
  let data: any = {};
  try {
    data = await response.json();
  } catch {
    /* non-JSON error body */
  }
  if (response.status === 401 && !path.startsWith('/auth/')) {
    // Session expired or signed out elsewhere: let the AuthProvider return to sign-in.
    window.dispatchEvent(new Event('divvy:unauthorized'));
  }
  if (!response.ok) throw new ApiError(data.error || `Request failed (${response.status}).`, response.status);
  return data as T;
}

export const post = <T,>(path: string, body: unknown) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body) });
