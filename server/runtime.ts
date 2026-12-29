export function isHostedDeployment(): boolean {
  return Boolean(
    process.env.CLOUDFLARE_WORKERS ||
      process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.NODE_ENV === 'production'
  );
}
