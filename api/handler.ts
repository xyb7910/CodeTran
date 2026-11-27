import { createApiApp } from '../server/app.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';

const app = createApiApp({ hosted: true });

export default function handleApi(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/api/handler') {
    const pathParam = url.searchParams.get('__ct_path');
    if (
      pathParam &&
      !/[?#\\\s]/.test(pathParam) &&
      !pathParam.split('/').some((part) => part === '.' || part === '..')
    ) {
      url.searchParams.delete('__ct_path');
      const qs = url.searchParams.toString();
      const cleanedPath = pathParam.replace(/^\/+/, '');
      req.url = `/api/${cleanedPath}${qs ? `?${qs}` : ''}`;
    }
  }
  return app(req, res);
}
