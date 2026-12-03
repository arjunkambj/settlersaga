import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { changeFrequency: "weekly", lastModified: "2026-11-12", priority: 1, url: `${SITE_URL}/` },
    {
      changeFrequency: "monthly",
      lastModified: "2026-11-12",
      priority: 0.8,
      url: `${SITE_URL}/how-to-play`,
    },
  ];
}
