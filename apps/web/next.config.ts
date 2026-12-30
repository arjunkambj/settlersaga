import type { NextConfig } from "next";

const ART_AND_SOUND_FOLDERS = [
  "game-assets",
  "home-assets",
  "music",
  "shared-assets",
  "sound-effects",
];

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  headers: async () =>
    ART_AND_SOUND_FOLDERS.map((folder) => ({
      headers: [
        { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
      ],
      source: `/${folder}/:path*`,
    })),
  images: {
    qualities: [75, 90],
    remotePatterns: [{ protocol: "https", hostname: "*.googleusercontent.com" }],
  },
  reactCompiler: true,
  transpilePackages: ["@settersaga/backend", "@settersaga/game"],
};

export default nextConfig;
