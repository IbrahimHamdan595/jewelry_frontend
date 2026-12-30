import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { useStoredUser } from "@/hooks/useStoredUser";
import AdminLayout from "@/app/admin/layout";
import { ApiError } from "@/lib/api-client";
import en from "@/i18n/en";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/dashboard", useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
const api = vi.hoisted(() => ({ get: vi.fn<(path: string) => Promise<unknown>>() }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api }));

// GET /auth/me answers the same user object as POST /auth/login.
const admin = { id: "u1", email: "a@b.c", name: "Fawaz", role: "ADMIN", is_active: true };
const Name = () => <p>{useStoredUser()?.name ?? "nobody"}</p>;

describe("useStoredUser", () => {
  beforeEach(() => { sessionStorage.clear(); api.get.mockReset(); });

  it("a stored user is used as it is: no request", () => {
    sessionStorage.setItem("mz_user", JSON.stringify(admin));
    render(<Name />);
    expect(screen.getByText("Fawaz")).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it("a tab with a session but no stored user asks once, stores the answer, and every reader gets it", async () => {
    api.get.mockResolvedValue(admin);
    render(<><Name /><Name /></>);
    await waitFor(() => expect(screen.getAllByText("Fawaz")).toHaveLength(2));
    expect(api.get.mock.calls).toEqual([["/auth/me"]]);
    expect(JSON.parse(sessionStorage.getItem("mz_user")!)).toEqual(admin);
  });

  it("no session (401): stays null and stores nothing", async () => {
    api.get.mockRejectedValue(new ApiError(401, "Not authenticated"));
    render(<Name />);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(screen.getByText("nobody")).toBeInTheDocument();
    expect(sessionStorage.getItem("mz_user")).toBeNull();
  });

  it("the admin menu fills in for such a tab", async () => {
    api.get.mockResolvedValue(admin);
    render(<AdminLayout><div>page</div></AdminLayout>);
    expect(await screen.findByRole("link", { name: en.nav.dashboard })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: en.nav.groupStock })).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});
