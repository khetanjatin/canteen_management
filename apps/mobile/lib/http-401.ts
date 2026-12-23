type UnauthorizedListener = () => void;

const unauthorizedListeners = new Set<UnauthorizedListener>();

export function onMobileUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export function emitMobileUnauthorized(): void {
  for (const listener of unauthorizedListeners) {
    listener();
  }
}

export function isAuthCredentialEndpoint(url: string): boolean {
  return (
    url.includes('/functions/v1/login-with-username') ||
    url.includes('/auth/v1/token') ||
    url.includes('/auth/v1/logout')
  );
}

export function createUnauthorizedAwareFetch(
  baseFetch: typeof fetch = fetch,
  onUnauthorized: () => void = emitMobileUnauthorized,
): typeof fetch {
  return async (input, init) => {
    const response = await baseFetch(input, init);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

    if (response.status === 401 && !isAuthCredentialEndpoint(url)) {
      onUnauthorized();
    }
    return response;
  };
}
