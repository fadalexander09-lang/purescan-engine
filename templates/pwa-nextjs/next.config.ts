import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  outputFileTracingRoot: resolve(__dirname, '../..'),
  outputFileTracingIncludes: { '/api/scan': ['../../data/rulepacks/*.json'] },
  transpilePackages: [
    '@purescan/core',
    '@purescan/connectors',
    '@purescan/verifier',
    '@purescan/inputs',
    '@purescan/i18n',
  ],
};

export default nextConfig;
