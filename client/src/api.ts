import type { ActivityLog, EquipmentItem, EquipmentStatus, User } from './types';

const TOKEN_KEY = 'eyerov_auth_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(path, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }

  return data as T;
}

export interface AppConfig {
  authMode: 'supabase' | 'local';
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
}

export function fetchConfig() {
  return request<AppConfig>('/api/config');
}

export function login(username: string, password: string) {
  return request<{ token: string; user: User }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
}

export function register(username: string, password: string) {
  return request<{ token: string; user: User }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
}

export function fetchMe() {
  return request<{ user: User }>('/api/auth/me');
}

export function fetchEquipment(params?: { search?: string; status?: string; type?: string }) {
  const query = new URLSearchParams();
  if (params?.search) query.set('search', params.search);
  if (params?.status && params.status !== 'All') query.set('status', params.status);
  if (params?.type && params.type !== 'All') query.set('type', params.type);
  const qs = query.toString();
  return request<{ items: EquipmentItem[] }>(`/api/equipment${qs ? `?${qs}` : ''}`);
}

export function fetchLogs(limit = 25) {
  return request<{ logs: ActivityLog[] }>(`/api/equipment/logs?limit=${limit}`);
}

export function createEquipment(payload: { name: string; type: string; status: EquipmentStatus }) {
  return request<{ item: EquipmentItem }>('/api/equipment', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function updateEquipment(
  id: number,
  payload: { name: string; type: string; status: EquipmentStatus }
) {
  return request<{ item: EquipmentItem }>(`/api/equipment/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export function updateEquipmentStatus(id: number, status: EquipmentStatus) {
  return request<{ item: EquipmentItem }>(`/api/equipment/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status })
  });
}

export function deleteEquipment(id: number) {
  return request<{ deletedId: number }>(`/api/equipment/${id}`, {
    method: 'DELETE'
  });
}
