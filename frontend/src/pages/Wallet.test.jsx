import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cartApi = vi.hoisted(() => ({ getWallet: vi.fn() }));
const authUser = vi.hoisted(() => ({ current: { _id: "u1", name: "Test" } }));

vi.mock("../api/cart", () => cartApi);
vi.mock("../api/auth", () => ({ default: () => authUser.current }));

import Wallet from "./Wallet";

const renderPage = () =>
  render(
    <MemoryRouter>
      <Wallet />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  authUser.current = { _id: "u1", name: "Test" };
});

describe("Wallet", () => {
  it("sends guests to sign in", () => {
    authUser.current = null;
    renderPage();
    expect(screen.queryByText("My wallet")).toBeNull();
  });

  it("shows the balance and ledger entries with signed amounts", async () => {
    cartApi.getWallet.mockResolvedValueOnce({
      balance: 1200,
      transactions: [
        {
          id: "t2",
          type: "credit",
          amount: 900,
          balanceAfter: 1200,
          reason: "order_cancel_refund",
          orderRef: "SV-1",
          createdAt: "2026-12-20T10:00:00.000Z",
        },
        {
          id: "t1",
          type: "debit",
          amount: 700,
          balanceAfter: 300,
          reason: "order_payment",
          orderRef: "SV-1",
          createdAt: "2026-12-19T10:00:00.000Z",
        },
      ],
    });
    renderPage();

    expect(await screen.findByText("Refund for cancelled order")).toBeInTheDocument();
    expect(screen.getByText("Order payment")).toBeInTheDocument();
    expect(screen.getByText("+₹900")).toBeInTheDocument();
    expect(screen.getByText("−₹700")).toBeInTheDocument();
    expect(screen.getByText("Balance ₹1,200")).toBeInTheDocument();
    expect(screen.getAllByText("SV-1").length).toBeGreaterThan(0);
  });

  it("shows a note for a negative balance and labels referral clawbacks", async () => {
    cartApi.getWallet.mockResolvedValueOnce({
      balance: -300,
      transactions: [
        {
          id: "t1",
          type: "debit",
          amount: 300,
          balanceAfter: -300,
          reason: "referral_clawback",
          orderRef: "SV-2",
          createdAt: "2026-12-21T10:00:00.000Z",
        },
      ],
    });
    renderPage();

    expect(await screen.findByText("Referral reward reversed after refund")).toBeInTheDocument();
    expect(screen.getByText("Balance -₹300")).toBeInTheDocument();
    expect(screen.getByText("-₹300")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(/adjusted against future credits/i);
  });

  it("shows pending referral rewards with their release timing", async () => {
    cartApi.getWallet.mockResolvedValueOnce({
      balance: 100,
      pendingReferralTotal: 450,
      pendingReferrals: [
        {
          id: "r2",
          amount: 300,
          title: "Friend reward",
          orderRef: "SV-3",
          releaseAt: "2026-12-28T10:00:00.000Z",
          createdAt: "2026-12-21T10:00:00.000Z",
        },
        {
          id: "r1",
          amount: 150,
          title: "One-time invite",
          orderRef: "SV-4",
          releaseAt: null,
          createdAt: "2026-12-22T10:00:00.000Z",
        },
      ],
      transactions: [],
    });
    renderPage();

    expect(await screen.findByText("Pending referral rewards")).toBeInTheDocument();
    expect(screen.getByText("Friend reward")).toBeInTheDocument();
    expect(screen.getByText("One-time invite")).toBeInTheDocument();
    expect(screen.getByText("+₹300")).toBeInTheDocument();
    expect(screen.getByText("+₹150")).toBeInTheDocument();
    expect(screen.getByText("₹450")).toBeInTheDocument();
    expect(screen.getByText(/Releases 28 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Releases after delivery and the return window/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "SV-3" })).toHaveAttribute("href", "/orders/SV-3");
  });

  it("hides the pending section when there are no pending referral rewards", async () => {
    cartApi.getWallet.mockResolvedValueOnce({
      balance: 100,
      pendingReferralTotal: 0,
      pendingReferrals: [],
      transactions: [],
    });
    renderPage();

    expect(await screen.findByText("No wallet transactions yet")).toBeInTheDocument();
    expect(screen.queryByText("Pending referral rewards")).toBeNull();
  });

  it("shows the empty state and retries after a load error", async () => {
    cartApi.getWallet.mockRejectedValueOnce({
      response: { data: { message: "Wallet down" } },
    });
    renderPage();

    expect(await screen.findByText("Wallet down")).toBeInTheDocument();
    expect(screen.queryByText("No wallet transactions yet")).toBeNull();

    cartApi.getWallet.mockResolvedValueOnce({ balance: 0, transactions: [] });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("No wallet transactions yet")).toBeInTheDocument();
    expect(screen.queryByText("Wallet down")).toBeNull();
  });
});
