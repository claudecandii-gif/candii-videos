/** Helpers for creatives whose video lives outside the app (Google Drive, Canva, …). */

export type VideoSource = "google_drive" | "canva" | "dropbox" | "other";

function parse(url: string): URL | null {
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/** Normalises and validates a pasted link. Returns null when it is not a usable https URL. */
export function normaliseVideoUrl(url: string): string | null {
  const u = parse(url);
  if (!u || /\s/.test(url.trim()) || url.length > 2000) return null;
  return u.toString();
}

export function videoSource(url: string): VideoSource {
  const host = parse(url)?.hostname.replace(/^www\./, "") ?? "";
  if (host === "drive.google.com" || host === "docs.google.com") return "google_drive";
  if (host === "canva.com" || host.endsWith(".canva.com") || host === "canva.link") return "canva";
  if (host === "dropbox.com" || host.endsWith(".dropbox.com")) return "dropbox";
  return "other";
}

export const SOURCE_LABELS: Record<VideoSource, string> = {
  google_drive: "Google Drive",
  canva: "Canva",
  dropbox: "Dropbox",
  other: "external link",
};

/** Google Drive file id from the usual share-link shapes. */
export function driveFileId(url: string): string | null {
  const u = parse(url);
  if (!u || videoSource(url) !== "google_drive") return null;
  const m = u.pathname.match(/\/file\/d\/([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  const id = u.searchParams.get("id");
  return id && /^[A-Za-z0-9_-]{10,}$/.test(id) ? id : null;
}

/**
 * An URL that can be shown in an <iframe> player, or null when the link can only be opened.
 * Drive: /file/d/<id>/preview. Canva: design view link with ?embed.
 */
export function embedUrlFor(url: string): string | null {
  const drive = driveFileId(url);
  if (drive) return `https://drive.google.com/file/d/${drive}/preview`;
  const u = parse(url);
  if (u && videoSource(url) === "canva" && /^\/design\/[A-Za-z0-9_-]+\//.test(u.pathname)) {
    const [, id, token] = u.pathname.split("/").filter(Boolean); // design, <id>, <token?>, view|edit|watch
    const keepToken = token && !["view", "edit", "watch"].includes(token);
    return `https://www.canva.com/design/${id}${keepToken ? `/${token}` : ""}/view?embed`;
  }
  return null;
}
