import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: resolve(__dirname, '../..'),
  ...(process.env.NEXT_PUBLIC_STATIC_DEMO === 'true'
    ? {
        output: 'export' as const,
        basePath: '/purescan-engine',
        assetPrefix: '/purescan-engine/',
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {
        output: 'standalone' as const,
        outputFileTracingIncludes: { '/api/scan': ['../../data/rulepacks/**/*'] },
      }),
  transpilePackages: [
    '@purescan/core',
    '@purescan/connectors',
    '@purescan/verifier',
    '@purescan/inputs',
    '@purescan/i18n',
  ],
};

export default nextConfig;
