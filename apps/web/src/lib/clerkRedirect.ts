import { useState } from "react";

const REDIRECT_STORAGE_KEY = "clerk_redirect";

export function sanitizeInternalRedirect(value: string | null | undefined, fallback = "/"): string {
  const raw = value?.trim() ?? "";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("://") || raw.includes("\\")) {
    return fallback;
  }
  return raw;
}

export function clerkAuthSwitchUrl(path: "/sign-in" | "/sign-up", redirectUrl: string): string {
  if (!redirectUrl || redirectUrl === "/") {
    return path;
  }
  return `${path}?redirect_url=${encodeURIComponent(redirectUrl)}`;
}

function isClerkAuthContinuation(pathname: string): boolean {
  return /^\/sign-(in|up)\/.+/.test(pathname);
}

export function resolveClerkRedirect(input: {
  pathname: string;
  search: string;
  stored: string | null;
  fallback?: string;
}): { redirect: string; stored: string | null } {
  const fallback = input.fallback ?? "/";
  const params = new URLSearchParams(input.search.startsWith("?") ? input.search.slice(1) : input.search);
  const queryRedirect = params.get("redirect_url");
  const sanitizedQuery = sanitizeInternalRedirect(queryRedirect, fallback);

  if (queryRedirect?.trim() && sanitizedQuery !== "/") {
    return { redirect: sanitizedQuery, stored: sanitizedQuery };
  }

  if (isClerkAuthContinuation(input.pathname)) {
    return {
      redirect: sanitizeInternalRedirect(input.stored, fallback),
      stored: input.stored,
    };
  }

  return { redirect: fallback, stored: null };
}

export function useFrozenClerkRedirect() {
  const [redirectUrl] = useState(() => {
    const resolved = resolveClerkRedirect({
      pathname: window.location.pathname,
      search: window.location.search,
      stored: sessionStorage.getItem(REDIRECT_STORAGE_KEY),
    });

    if (resolved.stored) {
      sessionStorage.setItem(REDIRECT_STORAGE_KEY, resolved.stored);
    } else {
      sessionStorage.removeItem(REDIRECT_STORAGE_KEY);
    }

    return resolved.redirect;
  });

  return redirectUrl;
}
