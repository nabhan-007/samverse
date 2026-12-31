import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { getToken, setToken } from "../../api/auth";
import ChangePassword from "./ChangePassword";

const renderForm = () => {
  const client = { put: vi.fn() };
  render(<ChangePassword client={client} />);
  return client;
};

describe("ChangePassword validation", () => {
  it("requires the current password and a new password before calling the API", async () => {
    const client = renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    expect(await screen.findByText("Enter your current password")).toBeInTheDocument();
    expect(screen.getByText("Password must be at least 8 characters")).toBeInTheDocument();
    expect(client.put).not.toHaveBeenCalled();
  });

  it("rejects a weak password and a mismatched confirmation", async () => {
    const client = renderForm();
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "Old@1234" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "abcdefgh" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "abcdefgh" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    expect(
      await screen.findByText("Use upper case, lower case and a number"),
    ).toBeInTheDocument();
    expect(client.put).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "NewPass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "NewPass2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    expect(await screen.findByText("Passwords do not match")).toBeInTheDocument();
    expect(client.put).not.toHaveBeenCalled();
  });

  it("updates the password when the form is valid", async () => {
    setToken(null);
    const client = renderForm();
    client.put.mockResolvedValue({
      data: { message: "Password updated", token: "fresh-access-token" },
    });
    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "Old@1234" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "NewPass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "NewPass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    await waitFor(() =>
      expect(client.put).toHaveBeenCalledWith("/user/change-password", {
        currentPassword: "Old@1234",
        password: "NewPass1",
        confirmPassword: "NewPass1",
      }),
    );
    await waitFor(() => expect(getToken()).toBe("fresh-access-token"));
  });
});
