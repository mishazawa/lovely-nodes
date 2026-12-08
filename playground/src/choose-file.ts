import type { ChooseFile } from "@lovely-nodes/editor";

/**
 * The playground's `chooseFile` (ADR 0037): the browser's own file dialog. A page
 * never learns a file's path, so the pick is its name, which is what an ffmpeg
 * command run next to the file would use. Closing the dialog picks nothing.
 */
export function browserChooseFile(document: Document): ChooseFile {
  return () =>
    new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.addEventListener("change", () => resolve(input.files?.[0]?.name ?? null), { once: true });
      input.addEventListener("cancel", () => resolve(null), { once: true });
      input.click();
    });
}
