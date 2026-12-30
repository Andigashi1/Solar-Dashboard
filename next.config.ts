import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },

  images: {
    remotePatterns: [
      // APOD media is no longer only on apod.nasa.gov: recent entries are
      // served from science.nasa.gov / assets.science.nasa.gov, which
      // next/image rejected ("hostname is not configured"), breaking the
      // Image of the Day. Allow every nasa.gov subdomain.
      {
        protocol: "https",
        hostname: "**.nasa.gov",
      },
      {
        protocol: "https",
        hostname: "www.youtube.com",
      },
      {
        protocol: "https",
        hostname: "i.ytimg.com",
      },
    ],
  },
};

export default nextConfig;
