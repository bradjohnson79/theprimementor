import test from "node:test";
import assert from "node:assert/strict";
import { clerkAuthSwitchUrl, resolveClerkRedirect, sanitizeInternalRedirect } from "./clerkRedirect.ts";

test("sanitizeInternalRedirect keeps in-app paths and rejects open redirects", () => {
  assert.equal(sanitizeInternalRedirect("/courses/trauma-transcendence"), "/courses/trauma-transcendence");
  assert.equal(sanitizeInternalRedirect("https://evil.example"), "/");
  assert.equal(sanitizeInternalRedirect("//evil.example"), "/");
});

test("a fresh sign-up visit ignores a leftover Star Initiation redirect", () => {
  const resolved = resolveClerkRedirect({
    pathname: "/sign-up",
    search: "",
    stored: "/sessions/star-initiation/book",
  });

  assert.equal(resolved.redirect, "/");
  assert.equal(resolved.stored, null);
});

test("course sign-in keeps the course return path", () => {
  const resolved = resolveClerkRedirect({
    pathname: "/sign-in",
    search: "?redirect_url=%2Fcourses%2Ftrauma-transcendence",
    stored: "/sessions/star-initiation/book",
  });

  assert.equal(resolved.redirect, "/courses/trauma-transcendence");
  assert.equal(resolved.stored, "/courses/trauma-transcendence");
});

test("Clerk continuation steps reuse the stored course redirect", () => {
  const resolved = resolveClerkRedirect({
    pathname: "/sign-in/factor-one",
    search: "",
    stored: "/courses/trauma-transcendence",
  });

  assert.equal(resolved.redirect, "/courses/trauma-transcendence");
  assert.equal(resolved.stored, "/courses/trauma-transcendence");
});

test("sign-in and sign-up links keep a non-home redirect", () => {
  assert.equal(
    clerkAuthSwitchUrl("/sign-up", "/courses/trauma-transcendence"),
    "/sign-up?redirect_url=%2Fcourses%2Ftrauma-transcendence",
  );
  assert.equal(clerkAuthSwitchUrl("/sign-in", "/"), "/sign-in");
});
