import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Zer · ዘር — crop rotations for a changing climate",
    short_name: "Zer ዘር",
    description: "NASA Earth data turned into crop-rotation choices for Ethiopian farmers. Works offline.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f4ec",
    theme_color: "#3f6b2a",
    lang: "am",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
