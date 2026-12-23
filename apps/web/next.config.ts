import type { NextConfig } from 'next';

const configuredBasePath = process.env.NEXT_PUBLIC_BASE_PATH?.trim() || '';

const nextConfig: NextConfig = {
  ...(configuredBasePath ? { basePath: configuredBasePath } : {}),
  transpilePackages: ['@gla-canteen/shared'],
  serverExternalPackages: ['pdfkit'],
};

export default nextConfig;
