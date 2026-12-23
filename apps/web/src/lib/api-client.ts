import { buildLoginRedirectPath, getBasePath, withBasePath } from './paths';

export class UnauthorizedError extends Error {
  readonly loginUrl: string;

  constructor(loginUrl: string, message = 'Session expired. Please sign in again.') {
    super(message);
    this.name = 'UnauthorizedError';
    this.loginUrl = loginUrl;
  }
}

export interface ApiClientOptions {
  basePath?: string;
  fetchImpl?: typeof fetch;
  getCurrentPath?: () => string;
  onUnauthorized?: (loginUrl: string) => void;
}

export function createApiClient(options: ApiClientOptions = {}) {
  const fetchFn = options.fetchImpl ?? ((input, init) => fetch(input, init));

  return async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
    const resolvedBasePath = options.basePath ?? getBasePath();
    const targetUrl = path.startsWith('http') ? path : withBasePath(path, resolvedBasePath);

    const response = await fetchFn(targetUrl, {
      credentials: 'same-origin',
      ...init,
    });

    if (response.status === 401) {
      let currentPath = '/';
      if (options.getCurrentPath) {
        currentPath = options.getCurrentPath();
      } else if (typeof window !== 'undefined') {
        currentPath = `${window.location.pathname}${window.location.search}`;
      }

      const fallbackLoginUrl = buildLoginRedirectPath(currentPath, resolvedBasePath, true);
      if (options.onUnauthorized) {
        options.onUnauthorized(fallbackLoginUrl);
      } else if (typeof window !== 'undefined') {
        window.location.assign(fallbackLoginUrl);
      }

      throw new UnauthorizedError(fallbackLoginUrl);
    }

    return response;
  };
}

export const apiFetch = createApiClient();
