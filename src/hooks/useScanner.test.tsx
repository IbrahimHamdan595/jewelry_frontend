import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { useScanner } from "@/hooks/useScanner";

function Harness({ onScan }: { onScan: (c: string) => void }) {
  useScanner(onScan);
  return <><input aria-label="box" data-scan-input /><input aria-label="discount" /></>;
}
const type = (target: Document | Element, text: string) => {
  for (const key of text) fireEvent.keyDown(target, { key });
  fireEvent.keyDown(target, { key: "Enter" });
};

describe("useScanner", () => {
  it("a scanner typing into the page (no field focused) is one scan", () => {
    const onScan = vi.fn();
    render(<Harness onScan={onScan} />);
    type(document.body, "FN-21K-0001");
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith("FN-21K-0001");
  });

  it("typing in the manual-entry box is that box's business, not a scan (no double add)", () => {
    const onScan = vi.fn();
    const { getByLabelText } = render(<Harness onScan={onScan} />);
    type(getByLabelText("box"), "FN-21K-0001");
    expect(onScan).not.toHaveBeenCalled();
  });

  it("a scan while another field (discount) has focus still adds the piece", () => {
    const onScan = vi.fn();
    const { getByLabelText } = render(<Harness onScan={onScan} />);
    type(getByLabelText("discount"), "FN-21K-0001");
    expect(onScan).toHaveBeenCalledWith("FN-21K-0001");
  });
});
