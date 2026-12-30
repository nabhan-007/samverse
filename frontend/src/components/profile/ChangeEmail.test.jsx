import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import ChangeEmail from "./ChangeEmail";

const fillCode = (code) => {
  code.split("").forEach((digit, index) => {
    fireEvent.change(screen.getByLabelText(`Digit ${index + 1}`), {
      target: { value: digit },
    });
  });
};

describe("ChangeEmail", () => {
  it("requires the current password and sends it with request and verify", async () => {
    const client = { post: vi.fn() };
    client.post.mockResolvedValueOnce({ data: { success: true } });
    client.post.mockResolvedValueOnce({
      data: { data: { email: "new@example.com" } },
    });
    const onChanged = vi.fn();

    render(<ChangeEmail currentEmail="old@example.com" onChanged={onChanged} client={client} />);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.change(screen.getByPlaceholderText("new@example.com"), {
      target: { value: "new@example.com" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    expect(await screen.findByText("Enter your current password")).toBeInTheDocument();
    expect(client.post).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "OldPass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    await waitFor(() =>
      expect(client.post).toHaveBeenCalledWith("/user/email-change", {
        email: "new@example.com",
        currentPassword: "OldPass1",
      }),
    );

    expect(await screen.findByText("We sent a 6-digit code to new@example.com")).toBeInTheDocument();
    fillCode("123456");
    fireEvent.click(screen.getByRole("button", { name: "Confirm new email" }));
    await waitFor(() =>
      expect(client.post).toHaveBeenCalledWith("/user/email-change/verify", {
        email: "new@example.com",
        code: "123456",
        currentPassword: "OldPass1",
      }),
    );
    expect(onChanged).toHaveBeenCalledWith({ email: "new@example.com" });
  });

  it("rejects an invalid new email before requesting a code", async () => {
    const client = { post: vi.fn() };
    render(<ChangeEmail currentEmail="old@example.com" onChanged={vi.fn()} client={client} />);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.change(screen.getByPlaceholderText("new@example.com"), {
      target: { value: "not-an-email" },
    });
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "OldPass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));

    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(client.post).not.toHaveBeenCalled();
  });
});
