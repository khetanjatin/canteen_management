export function normalizeBasePath(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed === '/') {
    return '';
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.replace(/\/+$/, '');
}

export function getBasePath(): string {
  return normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);
}

export function withBasePath(path: string, basePath: string = getBasePath()): string {
  const normalizedBase = normalizeBasePath(basePath);
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  if (!normalizedBase) {
    return normalizedPath;
  }

  if (
    normalizedPath === normalizedBase ||
    normalizedPath.startsWith(`${normalizedBase}/`) ||
    normalizedPath.startsWith(`${normalizedBase}?`)
  ) {
    return normalizedPath;
  }

  if (normalizedPath === '/') {
    return normalizedBase;
  }

  return `${normalizedBase}${normalizedPath}`;
}

export function stripBasePath(pathname: string, basePath: string = getBasePath()): string {
  const normalizedBase = normalizeBasePath(basePath);
  if (!normalizedBase) {
    return pathname || '/';
  }

  if (pathname === normalizedBase) {
    return '/';
  }

  if (pathname.startsWith(`${normalizedBase}/`)) {
    return pathname.slice(normalizedBase.length) || '/';
  }

  return pathname || '/';
}

/**
 * Ensures a post-login redirect target is an internal relative path
 * (without basePath duplicated, since Next.js router/redirect applies basePath).
 */
export function sanitizeRedirectTarget(
  rawNext: string | null | undefined,
  basePath: string = getBasePath(),
): string {
  if (!rawNext) {
    return '/';
  }

  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/';
  }

  const [pathnamePart, searchPart] = trimmed.split('?');
  const appRelativePathname = stripBasePath(pathnamePart || '/', basePath);

  if (appRelativePathname === '/login' || appRelativePathname.startsWith('/login?')) {
    return '/';
  }

  return searchPart ? `${appRelativePathname}?${searchPart}` : appRelativePathname;
}

/**
 * Builds the login URL preserving `next` and handling configured basePath cleanly.
 * Pass `includeBasePath = false` for Next.js `redirect()` / `router.push()` which auto-prepend basePath,
 * and `includeBasePath = true` for `window.location` or full response URLs.
 */
export function buildLoginRedirectPath(
  currentPathWithSearch: string,
  basePath: string = getBasePath(),
  includeBasePath: boolean = true,
): string {
  const target = sanitizeRedirectTarget(currentPathWithSearch, basePath);
  const loginRoute =
    target && target !== '/' ? `/login?next=${encodeURIComponent(target)}` : '/login';

  return includeBasePath ? withBasePath(loginRoute, basePath) : loginRoute;
}
