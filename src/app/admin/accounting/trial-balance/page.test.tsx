import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import TrialBalancePage from "@/app/admin/accounting/trial-balance/page";
import { LanguageProvider } from "@/context/LanguageContext";
import { ApiError } from "@/lib/api-client";
import en from "@/i18n/en";

const tb = { as_of: "2026-12-04", accounts: [], balanced: true, metal_balanced: true };
vi.mock("@/lib/accounting", () => ({ accounting: { trialBalance: vi.fn(() => Promise.resolve(tb)) } }));
const dl = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), downloadFile: dl }));

describe("trial balance Excel button", () => {
  it("shows the backend's refusal text when the export is refused (501 until Phase 13)", async () => {
    dl.mockRejectedValue(new ApiError(501, "Excel export is not available yet."));
    render(<LanguageProvider initialLang="en"><TrialBalancePage /></LanguageProvider>);
    fireEvent.click(screen.getByRole("button", { name: en.accounting.common.run }));
    fireEvent.click(await screen.findByRole("button", { name: en.accounting.common.downloadExcel }));
    expect(await screen.findByText("Excel export is not available yet.")).toBeInTheDocument();
    expect(dl).toHaveBeenCalledWith(expect.stringContaining("/accounting/trial-balance?as_of="), expect.stringMatching(/^trial-balance-.*\.xlsx$/));
  });
});
