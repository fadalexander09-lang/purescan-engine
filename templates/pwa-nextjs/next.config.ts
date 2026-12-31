import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@purescan/core',
    '@purescan/connectors',
    '@purescan/verifier',
    '@purescan/inputs',
    '@purescan/i18n',
  ],
};

export default nextConfig;
