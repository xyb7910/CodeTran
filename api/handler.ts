import { createApiApp } from '../server/app.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';

const app = createApiApp({ hosted: true });

export default function handleApi(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/api/handler') {
    const pathParam = url.searchParams.get('__ct_path');
    // Vercel may pass the rewrite destination as the request URL.
    if (
      pathParam &&
      !/[?#\\\s]/.test(pathParam) &&
      !pathParam.split('/').some((part) => part === '.' || part === '..')
    ) {
      req.url = '/api/' + pathParam;
    }
  }
  app(req, res);
}
