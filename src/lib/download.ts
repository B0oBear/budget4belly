/** Saves something made in the browser as a file. */
export function download(content: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // phones can ask before saving, so the file has to outlive the tap
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
