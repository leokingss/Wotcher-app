import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { onAuthStateChange: vi.fn() },
    storage: {
      from: () => ({
        createSignedUrls: async (paths: string[]) => ({
          data: paths.map((path) =>
            path.includes("hidden")
              ? { path, signedUrl: null, error: "not allowed" }
              : { path, signedUrl: `https://signed.example/${path}?token=t`, error: null },
          ),
        }),
      }),
    },
  },
}));

import { mediaPath, signMediaDeep } from "./mediaUrl";

const BASE = "https://x.supabase.co/storage/v1/object";

describe("media file addresses", () => {
  it("recognises only files in the media bucket", () => {
    expect(mediaPath(`${BASE}/public/media/u1/a.jpg`)).toBe("u1/a.jpg");
    expect(mediaPath(`${BASE}/sign/media/u1/stories/b.png?token=abc`)).toBe("u1/stories/b.png");
    expect(mediaPath(`${BASE}/public/avatars/u1/a.jpg`)).toBeNull();
    expect(mediaPath("https://images.unsplash.com/photo-1")).toBeNull();
    expect(mediaPath(null)).toBeNull();
  });

  it("swaps media files the viewer may open and leaves everything else alone", async () => {
    const rows = [
      { id: 1, image_url: `${BASE}/public/media/u1/a.jpg`, profile: { avatar_url: `${BASE}/public/avatars/u1/p.jpg` } },
      { id: 2, image_url: "https://images.unsplash.com/photo-1" },
      { id: 3, image_url: `${BASE}/public/media/u2/hidden.jpg` },
    ];
    const out = await signMediaDeep(rows);
    expect(out[0].image_url).toBe("https://signed.example/u1/a.jpg?token=t");
    expect(out[0].profile.avatar_url).toBe(rows[0].profile.avatar_url);
    expect(out[1].image_url).toBe(rows[1].image_url);
    expect(out[2].image_url).toBe(rows[2].image_url);
  });
});
