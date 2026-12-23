import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

export const mobileQueryKeys = {
  versionGate: ['mobile', 'version-gate'] as const,
  serverTime: ['mobile', 'server-time'] as const,
  profile: (userId: string) => ['mobile', 'profile', userId] as const,
  canteens: ['mobile', 'canteens'] as const,
  canteen: (canteenId: string) => ['mobile', 'canteen', canteenId] as const,
};

export function isUnauthorizedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const errObj = error as { status?: unknown; code?: unknown; message?: unknown };
  if (errObj.status === 401 || errObj.code === 'PGRST301' || errObj.code === '401') {
    return true;
  }
  if (typeof errObj.message === 'string') {
    const msg = errObj.message.toLowerCase();
    return (
      msg.includes('jwt expired') ||
      msg.includes('invalid jwt') ||
      msg.includes('unauthorized') ||
      msg.includes('status 401')
    );
  }
  return false;
}

function shouldSkipRetry(error: unknown): boolean {
  if (isUnauthorizedError(error)) return true;
  if (error && typeof error === 'object') {
    const status = (error as { status?: unknown }).status;
    if (status === 400 || status === 403 || status === 404) {
      return true;
    }
  }
  return false;
}

export function createMobileQueryClient(onUnauthorized: () => void): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        if (isUnauthorizedError(error)) {
          onUnauthorized();
        }
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        if (isUnauthorizedError(error)) {
          onUnauthorized();
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        refetchOnReconnect: true,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (shouldSkipRetry(error)) {
            return false;
          }
          return failureCount < 2;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}
