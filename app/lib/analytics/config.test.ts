import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getPosthogConfig } from "./config.ts";

describe("getPosthogConfig", () => {
  beforeEach(() => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "phc_test");
    vi.stubEnv("PUBLIC_POSTHOG_API_HOST", "https://posthog.example.com");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the key and host when both are set", () => {
    expect(getPosthogConfig()).toEqual({
      apiKey: "phc_test",
      apiHost: "https://posthog.example.com",
    });
  });

  it("is off without a key", () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", undefined);
    expect(getPosthogConfig()).toBeNull();
  });

  it("is off with an empty key", () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "");
    expect(getPosthogConfig()).toBeNull();
  });

  it("is off with a personal API key instead of a project key", () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "phx_secret");
    expect(getPosthogConfig()).toBeNull();
  });

  it("is off without a host", () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_HOST", undefined);
    expect(getPosthogConfig()).toBeNull();
  });

  it("is off with an empty host", () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_HOST", "");
    expect(getPosthogConfig()).toBeNull();
  });
});
