/**
 * Return a sanitized, clickable Google Drive folder URL if it looks like a real Drive link.
 * Filters out mock, pending, or error placeholder folder IDs.
 */
export function getValidDriveFolderUrl(url?: string | null): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.includes("mock_") ||
    lower.includes("pending_drive_") ||
    lower.includes("err_")
  ) {
    return null;
  }

  if (
    !lower.startsWith("https://drive.google.com/") &&
    !lower.startsWith("http://drive.google.com/")
  ) {
    return null;
  }

  return trimmed.replace(/^http:\/\//i, "https://");
}
