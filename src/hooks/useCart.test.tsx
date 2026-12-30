import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CartProvider, useCart, type CartItem } from "@/hooks/useCart";

const ring: CartItem = {
  cartId: "r1", kind: "PRODUCT", productId: "p1", code: "R-1", nameEn: "Ring", karat: "K21",
  weightGrams: 5, quantity: 1, goldRate24k: 141.66, unitPrice: 700, finalPrice: 700,
};

function Probe() {
  const { items, addItem, clear, discountPercent, setDiscountPercent } = useCart();
  return (
    <div>
      <span data-testid="count">{items.length}</span>
      <span data-testid="disc">{discountPercent}</span>
      <button onClick={() => addItem(ring)}>add</button>
      <button onClick={() => clear()}>clear</button>
      <button onClick={() => setDiscountPercent(5)}>discount</button>
    </div>
  );
}

const mount = () => render(<CartProvider maxDiscountPercent={10}><Probe /></CartProvider>);

describe("CartProvider persistence", () => {
  beforeEach(() => sessionStorage.clear());

  it("rehydrates the items after a remount", () => {
    const first = mount();
    fireEvent.click(screen.getByText("add"));
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    first.unmount();

    mount();
    expect(screen.getByTestId("count")).toHaveTextContent("1");
  });

  it("rehydrates the discount", () => {
    const first = mount();
    fireEvent.click(screen.getByText("discount"));
    first.unmount();

    mount();
    expect(screen.getByTestId("disc")).toHaveTextContent("5");
  });

  it("forgets the cart after clear()", () => {
    const first = mount();
    fireEvent.click(screen.getByText("add"));
    fireEvent.click(screen.getByText("clear"));
    first.unmount();

    mount();
    expect(screen.getByTestId("count")).toHaveTextContent("0");
  });

  it("ignores a corrupt stored cart instead of crashing the till", () => {
    sessionStorage.setItem("mz_cart", "{not json");
    mount();
    expect(screen.getByTestId("count")).toHaveTextContent("0");
  });
});

describe("CartProvider — rescanning a product whose rate moved", () => {
  beforeEach(() => sessionStorage.clear());

  function Lines() {
    const { items, addItem } = useCart();
    const moved = { ...ring, cartId: "r2", goldRate24k: 145.2, unitPrice: 717.5, finalPrice: 717.5 };
    return (
      <div>
        <span data-testid="lines">{items.map((i) => `${i.cartId}:${i.quantity}:${i.goldRate24k}:${i.unitPrice}:${i.finalPrice}`).join("|")}</span>
        <button onClick={() => addItem(ring)}>old rate</button>
        <button onClick={() => addItem(moved)}>new rate</button>
      </div>
    );
  }
  const scan = (...names: string[]) => {
    render(<CartProvider><Lines /></CartProvider>);
    names.forEach((n) => fireEvent.click(screen.getByText(n)));
    return screen.getByTestId("lines").textContent;
  };

  it("a new rate reprices the line and leaves the quantity alone", () => {
    expect(scan("old rate", "new rate")).toBe("r1:1:145.2:717.5:717.5");
  });

  it("a line of two is repriced as two; the next scan at that rate adds one", () => {
    expect(scan("old rate", "old rate", "new rate")).toBe("r1:2:145.2:717.5:1435");
    fireEvent.click(screen.getByText("new rate"));
    expect(screen.getByTestId("lines")).toHaveTextContent("r1:3:145.2:717.5:2152.5");
  });

  it("the same rate still adds one more", () => {
    expect(scan("old rate", "old rate")).toBe("r1:2:141.66:700:1400");
  });
});
