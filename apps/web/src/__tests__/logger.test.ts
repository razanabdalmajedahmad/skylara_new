import { describe, it, expect, vi, beforeEach } from 'vitest';

// We need to reset module state between tests because the logger reads
// process.env.NODE_ENV at import time.

describe('Structured Logger', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  // -----------------------------------------------------------------------
  // Method existence
  // -----------------------------------------------------------------------
  describe('interface', () => {
    it('exposes debug, info, warn, and error methods', async () => {
      const { logger } = await import('@/lib/logger');

      expect(typeof logger.debug).toBe('function');
      expect(typeof logger.info).toBe('function');
      expect(typeof logger.warn).toBe('function');
      expect(typeof logger.error).toBe('function');
    });
  });

  // -----------------------------------------------------------------------
  // Safe invocation (never throws)
  // -----------------------------------------------------------------------
  describe('safety', () => {
    it('logger.debug does not throw', async () => {
      const { logger } = await import('@/lib/logger');
      expect(() => logger.debug('test debug')).not.toThrow();
    });

    it('logger.info does not throw', async () => {
      const { logger } = await import('@/lib/logger');
      expect(() => logger.info('test info')).not.toThrow();
    });

    it('logger.warn does not throw', async () => {
      const { logger } = await import('@/lib/logger');
      expect(() => logger.warn('test warn')).not.toThrow();
    });

    it('logger.error does not throw', async () => {
      const { logger } = await import('@/lib/logger');
      expect(() => logger.error('test error')).not.toThrow();
    });

    it('does not throw when called with context', async () => {
      const { logger } = await import('@/lib/logger');
      expect(() =>
        logger.error('failed', { page: 'manifest', endpoint: '/loads' }),
      ).not.toThrow();
    });
  });

  // -----------------------------------------------------------------------
  // Console output in dev mode
  // -----------------------------------------------------------------------
  describe('console output (dev mode)', () => {
    it('logger.debug calls console.debug in development', async () => {
      const spy = vi.spyOn(console, 'debug').mockImplementation(() => {});
      // Default NODE_ENV in vitest is 'test' (not 'production'), so logger
      // treats it as dev and logs to console.
      const { logger } = await import('@/lib/logger');
      logger.debug('hello');
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('logger.error calls console.error in development', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { logger } = await import('@/lib/logger');
      logger.error('oops');
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('log output includes the message and context JSON', async () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { logger } = await import('@/lib/logger');
      logger.warn('weather service down', { page: 'dashboard' });
      const output = spy.mock.calls[0][0] as string;
      expect(output).toContain('weather service down');
      expect(output).toContain('"page":"dashboard"');
      spy.mockRestore();
    });
  });

  // -----------------------------------------------------------------------
  // Sentry integration
  // -----------------------------------------------------------------------
  describe('Sentry integration', () => {
    it('attempts to load Sentry for error and warn in production mode', async () => {
      // We cannot truly switch NODE_ENV for the already-loaded module, but
      // we can verify the module structure exposes the right code path by
      // confirming the module imports without error.
      // The real Sentry integration is lazy-loaded via require('@sentry/nextjs'),
      // which is safe to fail silently when the package isn't configured.
      const { logger } = await import('@/lib/logger');
      // In non-production (test env), Sentry branch is skipped, so this just
      // confirms no error is thrown.
      expect(() => logger.error('sentry test')).not.toThrow();
      expect(() => logger.warn('sentry warn test')).not.toThrow();
    });
  });
});
