import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { LanguageProvider } from "@/context/LanguageContext";
import ar from "@/i18n/ar";

function renderDialog(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}, lang: "en" | "ar" = "en") {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <LanguageProvider initialLang={lang}>
      <ConfirmDialog open title="Collect payment?" message="Collect $10 by CASH." confirmLabel="Yes, collect"
        onConfirm={onConfirm} onCancel={onCancel} {...props} />
    </LanguageProvider>,
  );
  return { ...view, onConfirm, onCancel };
}

describe("ConfirmDialog", () => {
  it("renders nothing while closed", () => {
    const { container } = renderDialog({ open: false });
    expect(container).toBeEmptyDOMElement();
  });

  it("is an alertdialog named by its title and described by its message", () => {
    renderDialog();
    const dialog = screen.getByRole("alertdialog", { name: "Collect payment?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Collect $10 by CASH.");
  });

  it("takes no margin from a spaced column around it, which left a strip above the backdrop", () => {
    const { container } = renderDialog();
    expect(container.firstElementChild).toHaveClass("fixed", "inset-0", "!m-0");
  });

  it("Yes confirms; No, Escape and a click outside cancel", () => {
    const { onConfirm, onCancel, container } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Yes, collect" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(container.ownerDocument.querySelector('[role="presentation"]')!);
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it("starts on Yes for an ordinary action, on Cancel for a dangerous one", () => {
    const view = renderDialog();
    expect(screen.getByRole("button", { name: "Yes, collect" })).toHaveFocus();
    view.unmount();
    renderDialog({ tone: "danger", confirmLabel: "Yes, cancel order" });
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("while the action runs nothing can be pressed twice or dismissed", () => {
    const { onCancel } = renderDialog({ busy: true, busyLabel: "Processing…" });
    expect(screen.getByRole("button", { name: "Processing…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("shows the failure inside the dialog, and holds extra fields", () => {
    renderDialog({ error: "Only pending orders can be paid", children: <input aria-label="Reason" /> });
    expect(screen.getByRole("alert")).toHaveTextContent("Only pending orders can be paid");
    expect(screen.getByLabelText("Reason")).toBeInTheDocument();
  });

  it("Arabic: the default cancel button is translated", () => {
    renderDialog({}, "ar");
    expect(screen.getByRole("button", { name: ar.common.cancel })).toBeInTheDocument();
  });
});
