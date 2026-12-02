import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    basePath: "/asset-management-system",

    allowedDevOrigins: [
        "192.168.32.1",
    ],

    turbopack: {
        root: path.resolve(__dirname),
    },
};

export default nextConfig;