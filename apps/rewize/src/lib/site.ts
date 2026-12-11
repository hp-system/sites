// Who we are and whether search engines may index us.
// Indexing needs BOTH: SITE_ENV=production AND a production host in the request. Everything else
// (rewize-new.rewize.app, localhost) is noindex, so the preview can never enter Google by accident.
export const PRODUCTION_HOSTS = ['www.rewize.com', 'rewize.com'];

export function requestHost(request: Request): string {
  const h = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
  return h.split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
}

export function indexable(request: Request): boolean {
  return process.env.SITE_ENV === 'production' && PRODUCTION_HOSTS.includes(requestHost(request));
}
