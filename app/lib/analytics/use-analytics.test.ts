import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { startPosthog, stopPosthog } from "./posthog-browser.ts";
import { usePosthog } from "./use-analytics.ts";

vi.mock("./posthog-browser.ts", () => ({ startPosthog: vi.fn(), stopPosthog: vi.fn() }));

const config = { apiKey: "phc_test", apiHost: "https://ph.example.com" };

type Props = { consent: boolean | undefined };

function render(consent: boolean | undefined) {
  return renderHook(({ consent }: Props) => usePosthog(config, consent), {
    initialProps: { consent },
  });
}

describe("usePosthog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(startPosthog).mockResolvedValue();
  });

  it.each([true, false, undefined])("does nothing without configuration (%s)", (consent) => {
    renderHook(() => usePosthog(null, consent));

    expect(startPosthog).not.toHaveBeenCalled();
    expect(stopPosthog).not.toHaveBeenCalled();
  });

  it.each([false, undefined])("does not start PostHog when consent is %s", (consent) => {
    render(consent);

    expect(startPosthog).not.toHaveBeenCalled();
    expect(stopPosthog).toHaveBeenCalled();
  });

  it("starts PostHog with consent, and stops it when consent is withdrawn", () => {
    const { rerender } = render(true);
    expect(startPosthog).toHaveBeenCalledExactlyOnceWith(config);
    expect(stopPosthog).not.toHaveBeenCalled();

    rerender({ consent: false });
    expect(stopPosthog).toHaveBeenCalledOnce();
  });

  it("survives a PostHog that cannot be loaded", async () => {
    // Vitest fails the run on an unhandled rejection.
    vi.mocked(startPosthog).mockRejectedValue(new Error("blocked"));
    render(true);
    await new Promise((resolve) => setTimeout(resolve));
  });
});
