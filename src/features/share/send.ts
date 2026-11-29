/**
 * Hand one file to the OS share sheet (plan §12.1): AirDrop, Quick Share, Messages, email,
 * Drive. Uses `navigator.share({ files })` wherever the browser can share files, phones and
 * desktops alike; elsewhere the file is downloaded and the caller shows a hint.
 */
import { download } from '../../ui/download';

export type SendResult = 'shared' | 'downloaded' | 'cancelled';

export function canShareFiles(files: File[]): boolean {
  return typeof navigator.canShare === 'function' && navigator.canShare({ files });
}

/**
 * Throws `NotAllowedError` when the browser wants a fresh tap (building the file outlasted the
 * tap's user activation): offer a button that calls again.
 */
export async function sendFile(file: File, title: string): Promise<SendResult> {
  const files = [file];
  if (!canShareFiles(files)) {
    download(file);
    return 'downloaded';
  }
  try {
    await navigator.share({ files, title });
    return 'shared';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    throw e;
  }
}

export const needsFreshTap = (e: unknown) =>
  e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
