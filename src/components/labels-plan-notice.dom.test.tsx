// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => vi.fn());
vi.mock("@/lib/vendor-entitlement", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/vendor-entitlement")>()),
  vendorHasLabelAccess: access,
}));

import { merqoUpgradeUrl } from "@/lib/upgrade-url";
import { LabelsPlanNotice } from "./labels-plan-notice";

describe("LabelsPlanNotice", () => {
  beforeEach(() => access.mockReset());

  it("warns a vendor without label access and links to the upgrade", async () => {
    access.mockResolvedValue(false);
    render(await LabelsPlanNotice({ vendorId: "vendor-1" }));

    expect(access).toHaveBeenCalledWith("vendor-1");
    expect(screen.getByRole("note")).toHaveTextContent(
      /needs a paid plan or an active event pass/,
    );
    expect(
      screen.getByRole("link", { name: /Upgrade in your merqo account/i }),
    ).toHaveAttribute("href", merqoUpgradeUrl());
  });

  it.each([true, null])("renders nothing when access is %s", async (value) => {
    access.mockResolvedValue(value);
    const { container } = render(
      await LabelsPlanNotice({ vendorId: "vendor-1" }),
    );

    expect(container).toBeEmptyDOMElement();
  });
});
