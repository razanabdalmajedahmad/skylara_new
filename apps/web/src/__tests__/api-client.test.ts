import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  apiFetch,
  apiGet,
  apiPost,
  apiPut,
  apiDelete,
  APIError,
  getAuthToken,
  setAuthToken,
  clearAuthToken,
} from '@/lib/api';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mockFetchResponse(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  return vi.mocked(global.fetch).mockResolvedValueOnce(
    new Response(JSON.stringify(body), { ...init, headers }),
  );
}

function mockFetchText(body: string, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set('content-type', 'text/plain');
  return vi.mocked(global.fetch).mockResolvedValueOnce(
    new Response(body, { ...init, headers }),
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('API Client', () => {
  beforeEach(() => {
    vi.mocked(global.fetch).mockReset();
    localStorage.clear();
  });

  // -----------------------------------------------------------------------
  // URL construction
  // -----------------------------------------------------------------------
  describe('URL construction', () => {
    it('prepends the API_BASE_URL to the endpoint', async () => {
      mockFetchResponse({ ok: true });

      await apiFetch('/health');

      expect(global.fetch).toHaveBeenCalledTimes(1);
      const calledUrl = vi.mocked(global.fetch).mock.calls[0][0];
      expect(calledUrl).toMatch(/\/api\/health$/);
    });

    it('works with nested paths', async () => {
      mockFetchResponse({ data: [] });

      await apiGet('/loads/active');

      const calledUrl = vi.mocked(global.fetch).mock.calls[0][0];
      expect(calledUrl).toMatch(/\/api\/loads\/active$/);
    });
  });

  // -----------------------------------------------------------------------
  // Auth headers
  // -----------------------------------------------------------------------
  describe('auth headers', () => {
    it('includes Authorization header when token exists in localStorage', async () => {
      setAuthToken('test-jwt-token');
      mockFetchResponse({ data: [] });

      await apiFetch('/loads');

      const calledOptions = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
      const headers = calledOptions.headers as Record<string, string>;
      expect(headers['Authorization']).toBe('Bearer test-jwt-token');
    });

    it('omits Authorization header when no token exists', async () => {
      mockFetchResponse({ data: [] });

      await apiFetch('/loads');

      const calledOptions = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
      const headers = calledOptions.headers as Record<string, string>;
      expect(headers['Authorization']).toBeUndefined();
    });

    it('omits Authorization header when skipAuth is true', async () => {
      setAuthToken('test-jwt-token');
      mockFetchResponse({ data: [] });

      await apiFetch('/public/health', { skipAuth: true });

      const calledOptions = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
      const headers = calledOptions.headers as Record<string, string>;
      expect(headers['Authorization']).toBeUndefined();
    });
  });

  // -----------------------------------------------------------------------
  // Token helpers
  // -----------------------------------------------------------------------
  describe('token helpers', () => {
    it('getAuthToken returns null when no token set', () => {
      expect(getAuthToken()).toBeNull();
    });

    it('setAuthToken / getAuthToken round-trips', () => {
      setAuthToken('abc123');
      expect(getAuthToken()).toBe('abc123');
    });

    it('clearAuthToken removes auth and refresh tokens', () => {
      localStorage.setItem('auth_token', 'a');
      localStorage.setItem('refresh_token', 'r');
      clearAuthToken();
      expect(localStorage.getItem('auth_token')).toBeNull();
      expect(localStorage.getItem('refresh_token')).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // HTTP error handling
  // -----------------------------------------------------------------------
  describe('error handling', () => {
    it('throws APIError with status and code for non-ok responses', async () => {
      mockFetchResponse(
        { message: 'Unauthorized', code: 'AUTH_REQUIRED' },
        { status: 401, statusText: 'Unauthorized' },
      );

      await expect(apiFetch('/secure')).rejects.toThrow(APIError);

      try {
        mockFetchResponse(
          { message: 'Forbidden', code: 'ROLE_DENIED' },
          { status: 403, statusText: 'Forbidden' },
        );
        await apiFetch('/admin');
      } catch (err) {
        expect(err).toBeInstanceOf(APIError);
        const apiErr = err as APIError;
        expect(apiErr.status).toBe(403);
        expect(apiErr.code).toBe('ROLE_DENIED');
        expect(apiErr.message).toBe('Forbidden');
      }
    });

    it('uses statusText as fallback when response has no body message', async () => {
      const headers = new Headers({ 'content-type': 'application/json' });
      vi.mocked(global.fetch).mockResolvedValueOnce(
        new Response(JSON.stringify({}), { status: 500, statusText: 'Internal Server Error', headers }),
      );

      try {
        await apiFetch('/fail');
      } catch (err) {
        const apiErr = err as APIError;
        expect(apiErr.status).toBe(500);
        expect(apiErr.message).toBe('Internal Server Error');
      }
    });

    it('handles network errors gracefully', async () => {
      vi.mocked(global.fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));

      await expect(apiFetch('/offline')).rejects.toThrow('Failed to fetch');
    });

    it('handles JSON parse errors without crashing', async () => {
      const headers = new Headers({ 'content-type': 'application/json' });
      vi.mocked(global.fetch).mockResolvedValueOnce(
        new Response('not-valid-json{{{', { status: 200, headers }),
      );

      // The response has content-type json but invalid body.
      // apiFetch tries json() then falls back to null, and since status is ok,
      // it returns null rather than throwing.
      const result = await apiFetch('/broken-json');
      expect(result).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // HTTP method convenience helpers
  // -----------------------------------------------------------------------
  describe('HTTP method helpers', () => {
    it('apiGet sends a GET request', async () => {
      mockFetchResponse({ items: [] });
      await apiGet('/items');

      const opts = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
      expect(opts.method).toBe('GET');
    });

    it('apiPost sends a POST request with JSON body', async () => {
      mockFetchResponse({ id: 1 });
      await apiPost('/items', { name: 'Canopy' });

      const opts = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
      expect(opts.method).toBe('POST');
      expect(opts.body).toBe(JSON.stringify({ name: 'Canopy' }));
    });

    it('apiPut sends a PUT request', async () => {
      mockFetchResponse({ id: 1 });
      await apiPut('/items/1', { name: 'Updated' });

      const opts = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
      expect(opts.method).toBe('PUT');
    });

    it('apiDelete sends a DELETE request', async () => {
      mockFetchResponse({ success: true });
      await apiDelete('/items/1');

      const opts = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
      expect(opts.method).toBe('DELETE');
    });
  });

  // -----------------------------------------------------------------------
  // Content-type handling
  // -----------------------------------------------------------------------
  describe('content-type handling', () => {
    it('returns text when response is not JSON', async () => {
      mockFetchText('OK');
      const result = await apiFetch('/health');
      expect(result).toBe('OK');
    });
  });
});
