import { useLayoutEffect } from 'react';

/**
 * Give focus back to whatever had it when a dialog opened (plan §17). Radix returns focus only
 * to its own `Dialog.Trigger`; our dialogs open from ordinary buttons and menu items, so
 * without this, closing one leaves keyboard users at the top of the page.
 */
export function useReturnFocus(open: boolean): void {
  useLayoutEffect(() => {
    if (!open) return;
    // Layout effects run before Radix moves focus into the dialog.
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      // After Radix's own close handling, and only if focus was lost (not moved on purpose).
      setTimeout(() => {
        const now = document.activeElement;
        if (back?.isConnected && (!now || now === document.body)) back.focus();
      });
    };
  }, [open]);
}
