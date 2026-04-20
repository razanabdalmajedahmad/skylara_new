import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import { ToastProvider, useToast } from '@/components/Toast';

// ---------------------------------------------------------------------------
// Test helper component that exposes toast actions to the test
// ---------------------------------------------------------------------------
function TestConsumer({ action }: { action: (toast: ReturnType<typeof useToast>) => void }) {
  const toast = useToast();
  return (
    <button data-testid="trigger" onClick={() => action(toast)}>
      trigger
    </button>
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Toast system', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  // -----------------------------------------------------------------------
  // Fallback behaviour outside provider
  // -----------------------------------------------------------------------
  describe('useToast outside provider', () => {
    it('returns a fallback that does not throw', () => {
      let captured: ReturnType<typeof useToast> | null = null;

      function Grab() {
        captured = useToast();
        return null;
      }

      render(React.createElement(Grab));

      expect(captured).not.toBeNull();
      expect(() => captured!.success('hello')).not.toThrow();
      expect(() => captured!.error('bad')).not.toThrow();
      expect(() => captured!.info('note')).not.toThrow();
      expect(() => captured!.warning('careful')).not.toThrow();
      expect(() => captured!.toast('success', 'msg')).not.toThrow();
    });
  });

  // -----------------------------------------------------------------------
  // Rendering toasts inside provider
  // -----------------------------------------------------------------------
  describe('rendering within provider', () => {
    it('renders a success toast with the correct message', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(TestConsumer, {
            action: (t) => t.success('Jump logged!'),
          }),
        ),
      );

      await user.click(screen.getByTestId('trigger'));

      expect(screen.getByText('Jump logged!')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    it('renders an error toast', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(TestConsumer, {
            action: (t) => t.error('Network failure'),
          }),
        ),
      );

      await user.click(screen.getByTestId('trigger'));

      expect(screen.getByText('Network failure')).toBeInTheDocument();
    });

    it('renders an info toast', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(TestConsumer, {
            action: (t) => t.info('Weather updated'),
          }),
        ),
      );

      await user.click(screen.getByTestId('trigger'));

      expect(screen.getByText('Weather updated')).toBeInTheDocument();
    });

    it('renders a warning toast', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(TestConsumer, {
            action: (t) => t.warning('Wind speed high'),
          }),
        ),
      );

      await user.click(screen.getByTestId('trigger'));

      expect(screen.getByText('Wind speed high')).toBeInTheDocument();
    });
  });

  // -----------------------------------------------------------------------
  // Auto-dismiss
  // -----------------------------------------------------------------------
  describe('auto-dismiss', () => {
    it('toast disappears after the default duration (4000ms)', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(TestConsumer, {
            action: (t) => t.success('Will vanish'),
          }),
        ),
      );

      await user.click(screen.getByTestId('trigger'));
      expect(screen.getByText('Will vanish')).toBeInTheDocument();

      // Advance past the 4000ms default duration
      act(() => {
        vi.advanceTimersByTime(4500);
      });

      await waitFor(() => {
        expect(screen.queryByText('Will vanish')).not.toBeInTheDocument();
      });
    });

    it('toast with custom duration auto-dismisses at that duration', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(TestConsumer, {
            action: (t) => t.toast('info', 'Quick note', 1000),
          }),
        ),
      );

      await user.click(screen.getByTestId('trigger'));
      expect(screen.getByText('Quick note')).toBeInTheDocument();

      // Advance past custom 1000ms duration
      act(() => {
        vi.advanceTimersByTime(1500);
      });

      await waitFor(() => {
        expect(screen.queryByText('Quick note')).not.toBeInTheDocument();
      });
    });
  });

  // -----------------------------------------------------------------------
  // Manual dismiss
  // -----------------------------------------------------------------------
  describe('manual dismiss', () => {
    it('toast can be dismissed by clicking the close button', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(TestConsumer, {
            action: (t) => t.success('Dismiss me'),
          }),
        ),
      );

      await user.click(screen.getByTestId('trigger'));
      expect(screen.getByText('Dismiss me')).toBeInTheDocument();

      // The close button is the <button> sibling inside the alert
      const alert = screen.getByRole('alert');
      const closeBtn = alert.querySelector('button');
      expect(closeBtn).not.toBeNull();

      await user.click(closeBtn!);

      await waitFor(() => {
        expect(screen.queryByText('Dismiss me')).not.toBeInTheDocument();
      });
    });
  });
});
