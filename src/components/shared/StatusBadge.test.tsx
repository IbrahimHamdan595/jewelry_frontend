import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { LanguageProvider } from "@/context/LanguageContext";
import ar from "@/i18n/ar";
import type { OrderStatus } from "@/types/api";

// The OrderStatus enum as the API sends it (app/models: OrderStatus).
const STATUSES: OrderStatus[] = ["PENDING", "COMPLETED", "PARTIALLY_REFUNDED", "REFUNDED", "VOIDED", "CANCELLED"];

describe("StatusBadge (NEX-64)", () => {
  it.each(STATUSES)("%s is named in Arabic, with no English left", (status) => {
    const { container } = render(<LanguageProvider initialLang="ar"><StatusBadge status={status} /></LanguageProvider>);
    expect(screen.getByText(ar.orders.status[status])).toBeInTheDocument();
    expect(container.textContent).toMatch(/[؀-ۿ]/);
    expect(container.textContent).not.toMatch(/[A-Za-z]/);
  });

  it.each([
    ["PENDING", "pending"],
    ["COMPLETED", "paid"],
    ["PARTIALLY_REFUNDED", "partially refunded"],
    ["REFUNDED", "refunded"],
    ["VOIDED", "voided"],
    ["CANCELLED", "cancelled"],
  ] as const)("%s keeps its English wording and its colour", (status, wording) => {
    render(<StatusBadge status={status} />);
    const badge = screen.getByText(wording);
    expect(badge).toHaveClass("uppercase");
    expect(badge.className).toMatch(/text-status-(pending|completed|refunded|voided|cancelled)/);
  });

  it.each(STATUSES)("%s on the dark till screens uses a light text colour, not the admin one", (status) => {
    const { container } = render(<StatusBadge status={status} variant="dark" />);
    expect(container.querySelector("span")!.className).toMatch(/text-[a-z]+-300/);
    expect(container.querySelector("span")!.className).not.toMatch(/text-status-/);
  });

  it("a status this build has no name for is shown readably rather than dropped", () => {
    render(<LanguageProvider initialLang="ar"><StatusBadge status={"ON_HOLD" as OrderStatus} /></LanguageProvider>);
    expect(screen.getByText("on hold")).toBeInTheDocument();
  });
});
