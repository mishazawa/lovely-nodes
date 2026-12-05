/** Offers `text` as a file download named `fileName`. */
export function downloadText(document: Document, fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  // Revoke after the click has been handled, or some browsers cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Lets the user pick a file through `input` (an `<input type="file">`) and
 * calls `onText` with its contents. The input is cleared after each pick, so
 * choosing the same file again still fires.
 */
export function onFilePicked(
  input: HTMLInputElement,
  onText: (text: string, fileName: string) => void,
  onError: (message: string) => void,
): void {
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.value = "";
    if (file === undefined) return;
    file.text().then(
      (text) => onText(text, file.name),
      () => onError(`Could not read ${file.name}.`),
    );
  });
}
