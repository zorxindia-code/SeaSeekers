import { describe, expect, it } from "vitest";
import { TERMS } from "@/lib/booking";
import { policyLink } from "@/lib/links";
import { POLICIES, POLICY_PATHS } from "@/lib/policies";
import { defaults } from "@/lib/studio/defaults";

describe("policies", () => {
  it("open from the footer, as it is saved and as it starts out", () => {
    for (const path of POLICY_PATHS) {
      expect(policyLink(`https://seaseakersyachts.com/${path}/`)).toBe(`/${path}`);
      expect(policyLink(`https://www.seaseakersyachts.com/${path}`)).toBe(`/${path}`);
      expect(defaults["layout.footer"].legal.map((l) => l.href)).toContain(`/${path}`);
    }
    expect(policyLink("https://example.com/privacy-policy/")).toBe("https://example.com/privacy-policy/");
  });
  it("say the same terms as the booking form", () => {
    const text = POLICIES["refund-cancellation-policy"].body(defaults.business);
    for (const term of Object.values(TERMS)) expect(text).toContain(term);
  });
  it("link only to pages that exist", () => {
    for (const path of POLICY_PATHS)
      for (const [, to] of POLICIES[path].body(defaults.business).matchAll(/\]\(\/([^)]*)\)/g)) expect([...POLICY_PATHS, "orders"]).toContain(to);
  });
});
