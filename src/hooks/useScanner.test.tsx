import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, createEvent, act } from "@testing-library/react";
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

/** What a browser does with a keydown nobody prevented: the character lands in the field. */
function press(el: Element, key: string, { at = Date.now(), ...init }: { at?: number; isComposing?: boolean } = {}): boolean {
  const event = createEvent.keyDown(el, { key, ...init });
  Object.defineProperty(event, "timeStamp", { value: at }); // when the key was pressed; jsdom's own ignores the fake clock
  const allowed = fireEvent(el, event);
  if (allowed && key.length === 1 && el instanceof HTMLInputElement) fireEvent.change(el, { target: { value: el.value + key } });
  return allowed;
}

describe("useScanner — a scan while a field has focus", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function Field({ onScan }: { onScan: (c: string) => void }) {
    const [phone, setPhone] = useState("");
    useScanner(onScan);
    return <><input aria-label="phone" value={phone} onChange={(e) => setPhone(e.target.value)} /><button>pay</button></>;
  }
  function setup() {
    const onScan = vi.fn();
    const view = render(<Field onScan={onScan} />);
    const phone = view.getByLabelText("phone") as HTMLInputElement;
    phone.focus();
    return { onScan, phone, ...view };
  }
  /** Keys `gap` ms apart. */
  const keys = (el: HTMLInputElement, text: string, gap: number) => {
    for (const key of text) { press(el, key); act(() => { vi.advanceTimersByTime(gap); }); }
  };

  it("adds the piece and leaves what was typed before untouched", () => {
    const { onScan, phone } = setup();
    keys(phone, "03", 600);
    keys(phone, "RNG-21K-0042", 5);
    expect(press(phone, "Enter")).toBe(false); // the Enter is the scanner's, not the form's
    act(() => { vi.advanceTimersByTime(1000); });
    expect(onScan).toHaveBeenCalledExactlyOnceWith("RNG-21K-0042");
    expect(phone).toHaveValue("03");
  });

  it("human typing lands in the field as soon as 50 ms pass without another key", () => {
    const { onScan, phone } = setup();
    press(phone, "0");
    expect(phone).toHaveValue(""); // held: it could still be a scan
    act(() => { vi.advanceTimersByTime(51); });
    expect(phone).toHaveValue("0");
    keys(phone, "3123456", 150);
    expect(phone).toHaveValue("03123456");
    expect(onScan).not.toHaveBeenCalled();
  });

  it.each([50, 120])("a phone typed at %i ms a key, then Enter, is not a scan", (gap) => {
    const { onScan, phone } = setup();
    keys(phone, "03123", gap);
    expect(press(phone, "Enter")).toBe(true);
    expect(phone).toHaveValue("03123");
    expect(onScan).not.toHaveBeenCalled();
  });

  it("the slowest scanner speed is still a scan", () => {
    const { onScan, phone } = setup();
    keys(phone, "RNG-21K-0042", 49);
    press(phone, "Enter");
    expect(onScan).toHaveBeenCalledExactlyOnceWith("RNG-21K-0042");
    expect(phone).toHaveValue("");
  });

  it("a page that freezes for 80 ms mid-scan still gets one whole code", () => {
    const { onScan, phone } = setup();
    let at = Date.now();
    const scanned = (text: string) => { for (const key of text) press(phone, key, { at: (at += 5) }); };
    scanned("RNG-2");
    vi.setSystemTime(Date.now() + 80);
    act(() => { vi.advanceTimersToNextTimer(); }); // the overdue timer may run before the keys that queued up
    scanned("1K-0042");
    press(phone, "Enter", { at: at + 5 });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(onScan).toHaveBeenCalledExactlyOnceWith("RNG-21K-0042");
    expect(phone).toHaveValue("");
  });

  it("an accent being composed is the browser's: not held, and what came before goes in first", () => {
    const { onScan, phone } = setup();
    press(phone, "R");
    expect(press(phone, "Dead")).toBe(true);
    expect(phone).toHaveValue("R");
    expect(press(phone, "ê", { isComposing: true })).toBe(true);
    expect(press(phone, "Process", { isComposing: true })).toBe(true);
    expect(press(phone, "Enter", { isComposing: true })).toBe(true);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(phone).toHaveValue("Rê");
    expect(onScan).not.toHaveBeenCalled();
  });

  it("with no field focused, a slower scanner still scans", () => {
    const { onScan } = setup();
    for (const key of "RNG-21K-0042") { press(document.body, key); act(() => { vi.advanceTimersByTime(200); }); }
    press(document.body, "Enter");
    expect(onScan).toHaveBeenCalledExactlyOnceWith("RNG-21K-0042");
  });

  it("the characters go in at the caret, over a selection", () => {
    const { phone } = setup();
    fireEvent.change(phone, { target: { value: "03999456" } });
    phone.setSelectionRange(2, 5);
    keys(phone, "123", 100);
    act(() => { vi.advanceTimersByTime(500); });
    expect(phone).toHaveValue("03123456");
    expect(phone.selectionStart).toBe(5);
  });

  it("a short burst and Enter is not a scan: it is typed, and Enter keeps its own job", () => {
    const { onScan, phone } = setup();
    keys(phone, "0312", 20);
    expect(press(phone, "Enter")).toBe(true);
    expect(phone).toHaveValue("0312");
    expect(onScan).not.toHaveBeenCalled();
  });

  it.each([
    ["Tab", (el: HTMLInputElement) => press(el, "Tab")],
    ["Backspace", (el: HTMLInputElement) => press(el, "Backspace")],
    ["a click elsewhere", () => fireEvent.pointerDown(document.body)],
  ])("%s right after typing puts the characters in first", (_name, next) => {
    const { phone } = setup();
    keys(phone, "0312", 20);
    next(phone);
    expect(phone).toHaveValue("0312");
  });

  it("shortcuts, and Space on a button, are left to the browser", () => {
    const { phone, getByText } = setup();
    expect(fireEvent.keyDown(phone, { key: "v", metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(phone, { key: "a", ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(getByText("pay"), { key: " " })).toBe(true);
  });
});
