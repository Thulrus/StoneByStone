/**
 * "Open with StoneByStone" (plan §12.1): the installed app registers `file_handlers` for
 * `.sbs`, and the browser hands opened files over through `launchQueue`. They wait here until
 * the import flow (Home → Import) picks them up, so a received file goes straight to import or
 * the merge wizard.
 */
import { create } from 'zustand';

interface LaunchFiles {
  files: File[];
  add: (files: File[]) => void;
  /** The waiting files, removed from the queue. */
  take: () => File[];
}

export const useLaunchFiles = create<LaunchFiles>()((set, get) => ({
  files: [],
  add: (files) => set({ files: [...get().files, ...files] }),
  take: () => {
    const { files } = get();
    if (files.length) set({ files: [] });
    return files;
  },
}));

interface LaunchParams {
  files: readonly { kind: string; getFile: () => Promise<File> }[];
}
type LaunchWindow = Window & {
  launchQueue?: { setConsumer: (consumer: (params: LaunchParams) => void) => void };
};

/** Start listening for files the OS opens with the app (Chromium, installed PWA only). */
export function listenForLaunchFiles(w: Window = window): void {
  (w as LaunchWindow).launchQueue?.setConsumer((params) => {
    const handles = params.files.filter((h) => h.kind === 'file');
    if (!handles.length) return;
    void Promise.all(handles.map((h) => h.getFile())).then((files) =>
      useLaunchFiles.getState().add(files),
    );
  });
}
