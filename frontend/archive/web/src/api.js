export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    });
  } catch {
    throw new Error('Cannot reach the Divvy API. Make sure the server is running on port 4110.');
  }
  let data = {};
  try { data = await response.json(); } catch { /* non-JSON error body */ }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}
export const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });
