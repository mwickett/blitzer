import type { MetadataRoute } from "next";

/**
 * Lets a phone add Blitzer to its home screen as its own app: no browser
 * bars around the score pad, and it opens on the player's home.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Blitzer",
    short_name: "Blitzer",
    description: "Scores and statistics for Dutch Blitz",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#fff7ea",
    theme_color: "#fff7ea",
    icons: [
      { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "/android-chrome-256x256.png", sizes: "256x256", type: "image/png" },
    ],
  };
}
