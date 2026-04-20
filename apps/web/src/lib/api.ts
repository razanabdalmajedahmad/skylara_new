import { API_BASE_URL } from './constants';

export class APIError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    // Full response body from the failing request so callers can access
    // structured fields like `failedGates`, `blockers`, `rigStatus`, etc.
    // without having to re-parse or re-fetch. Backwards compatible — only
    // set when the response included JSON. Older call sites that only
    // consume `.message` still work unchanged.
    public readonly data?: any,
  ) {
    super(message);
    this.name = 'APIError';
  }
}

export const getAuthToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('auth_token');
};

export const setAuthToken = (token: string): void => {
  if (typeof window !== 'undefined') localStorage.setItem('auth_token', token);
};

/** Synced from session user dropzone; sent as X-Dropzone-Id for API parity with mobile. */
export const CONTEXT_DROPZONE_STORAGE_KEY = 'skylara_context_dropzone_id';

export const clearAuthToken = (): void => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem(CONTEXT_DROPZONE_STORAGE_KEY);
  }
};

// Latest x-request-id observed on any API response. Consumed by the bug-report
// modal so manual reports can be linked back to the request that was failing.
let _lastRequestId: string | null = null;
export const getLastRequestId = (): string | null => _lastRequestId;

interface FetchOptions extends RequestInit {
  data?: Record<string, any>;
  skipAuth?: boolean;
}

export const apiFetch = async <T = any>(
  endpoint: string,
  options: FetchOptions = {}
): Promise<T> => {
  const { data, skipAuth = false, ...fetchOptions } = options;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(fetchOptions.headers as Record<string, string> || {}),
  };

  if (!skipAuth) {
    const token = getAuthToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  if (typeof window !== 'undefined') {
    const dz = localStorage.getItem(CONTEXT_DROPZONE_STORAGE_KEY);
    if (dz && /^\d+$/.test(dz)) {
      headers['X-Dropzone-Id'] = dz;
    }
  }

  const url = `${API_BASE_URL}${endpoint}`;
  const body = data ? JSON.stringify(data) : undefined;

  const response = await fetch(url, {
    ...fetchOptions,
    headers,
    body,
  });

  // Record request id for the bug-report modal — harmless if absent.
  const rid = response.headers.get('x-request-id');
  if (rid) _lastRequestId = rid;

  const contentType = response.headers.get('content-type');
  const isJson = contentType?.includes('application/json');

  let responseData: any;
  try {
    responseData = isJson ? await response.json() : await response.text();
  } catch {
    responseData = null;
  }

  if (!response.ok) {
    const errorMessage = responseData?.message || responseData?.error || response.statusText;
    const errorCode = responseData?.code || 'UNKNOWN_ERROR';
    throw new APIError(response.status, errorCode, errorMessage, responseData);
  }

  return responseData as T;
};

export const apiGet = <T = any>(endpoint: string, options?: FetchOptions) =>
  apiFetch<T>(endpoint, { ...options, method: 'GET' });

export const apiPost = <T = any>(
  endpoint: string,
  data?: Record<string, any>,
  options?: FetchOptions
) => apiFetch<T>(endpoint, { ...options, method: 'POST', data });

export const apiPut = <T = any>(
  endpoint: string,
  data?: Record<string, any>,
  options?: FetchOptions
) => apiFetch<T>(endpoint, { ...options, method: 'PUT', data });

export const apiPatch = <T = any>(
  endpoint: string,
  data?: Record<string, any>,
  options?: FetchOptions
) => apiFetch<T>(endpoint, { ...options, method: 'PATCH', data });

export const apiDelete = <T = any>(endpoint: string, options?: FetchOptions) =>
  apiFetch<T>(endpoint, { ...options, method: 'DELETE' });
