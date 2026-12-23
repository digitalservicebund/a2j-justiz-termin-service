// @vitest-environment node
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CourtSelect } from "~/components/shared/CourtSelect";
import { courtGroups } from "~/core/domain/court/court";
import { NonceProvider } from "~/lib/web/csp-nonce";

const render = (nonce: string) =>
  renderToString(
    <NonceProvider nonce={nonce}>
      <CourtSelect
        id="court"
        name="courtCode"
        label="Gericht"
        groups={courtGroups}
        defaultValue={null}
      />
    </NonceProvider>,
  );

// The server's HTML of the field, as the CSP lets it in (ADR 17).
describe("the suggest field on the server", () => {
  it("writes its styles into <style> elements with the page's nonce", () => {
    const styles = render("nonce-a").match(/<style\b[^>]*>/gi) ?? [];
    expect(styles.length).toBeGreaterThan(0);
    for (const style of styles) expect(style).toContain('nonce="nonce-a"');
  });

  it("writes them again for the next page, with its nonce", () => {
    render("nonce-a");
    const styles = render("nonce-b").match(/<style\b[^>]*>/gi) ?? [];
    expect(styles.length).toBeGreaterThan(0);
    for (const style of styles) expect(style).toContain('nonce="nonce-b"');
  });

  it("has no style attributes, which the CSP blocks", () => {
    expect(render("nonce-a")).not.toMatch(/<[^>]+\sstyle="/);
  });
});
