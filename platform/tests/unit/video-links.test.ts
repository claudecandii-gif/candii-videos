import { describe, expect, it } from "vitest";
import { driveFileId, embedUrlFor, normaliseVideoUrl, videoSource } from "@/lib/video-links";

describe("video links", () => {
  it("accepts only https links", () => {
    expect(normaliseVideoUrl(" https://drive.google.com/file/d/1AbCdEfGhIjK/view ")).toBe("https://drive.google.com/file/d/1AbCdEfGhIjK/view");
    expect(normaliseVideoUrl("http://drive.google.com/x")).toBeNull();
    expect(normaliseVideoUrl("javascript:alert(1)")).toBeNull();
    expect(normaliseVideoUrl("not a link")).toBeNull();
  });

  it("recognises the source", () => {
    expect(videoSource("https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=sharing")).toBe("google_drive");
    expect(videoSource("https://www.canva.com/design/DAF123/abc/view")).toBe("canva");
    expect(videoSource("https://canva.link/xyz")).toBe("canva");
    expect(videoSource("https://www.dropbox.com/s/x/v.mp4")).toBe("dropbox");
    expect(videoSource("https://example.com/v.mp4")).toBe("other");
    expect(videoSource("https://drive.google.com.evil.test/file/d/1AbCdEfGhIjK/view")).toBe("other");
  });

  it("finds the Drive file id in common share links", () => {
    expect(driveFileId("https://drive.google.com/file/d/1AbCdEfGhIjK_-9/view?usp=sharing")).toBe("1AbCdEfGhIjK_-9");
    expect(driveFileId("https://drive.google.com/open?id=1AbCdEfGhIjK")).toBe("1AbCdEfGhIjK");
    expect(driveFileId("https://drive.google.com/drive/folders/1AbCdEfGhIjK")).toBeNull();
  });

  it("builds embeddable players for Drive and Canva only", () => {
    expect(embedUrlFor("https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=sharing")).toBe("https://drive.google.com/file/d/1AbCdEfGhIjK/preview");
    expect(embedUrlFor("https://www.canva.com/design/DAF123abc/Tok3n/view?utm_content=x")).toBe("https://www.canva.com/design/DAF123abc/Tok3n/view?embed");
    expect(embedUrlFor("https://www.canva.com/design/DAF123abc/edit")).toBe("https://www.canva.com/design/DAF123abc/view?embed");
    expect(embedUrlFor("https://canva.link/xyz")).toBeNull();
    expect(embedUrlFor("https://example.com/v.mp4")).toBeNull();
  });
});
