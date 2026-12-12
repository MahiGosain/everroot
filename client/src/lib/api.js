const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
export function getToken() { return localStorage.getItem("everroot_token"); }
export function setSession(token, user) {
  localStorage.setItem("everroot_token", token);
  localStorage.setItem("everroot_user", JSON.stringify(user));
}
export function clearSession() {
  localStorage.removeItem("everroot_token");
  localStorage.removeItem("everroot_user");
}
export async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (getToken()) headers.Authorization = `Bearer ${getToken()}`;
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}
