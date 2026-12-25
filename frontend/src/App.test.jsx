import { fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { RouteEffects } from "./App";

function Shell() {
  const navigate = useNavigate();
  return (
    <>
      <RouteEffects />
      <Link to="/cart">Cart link</Link>
      <Link to="/profile/edit#personal">Personal link</Link>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
      <main id="main-content" tabIndex={-1}>
        content
      </main>
    </>
  );
}

const renderAt = (entries, initialIndex = 0) =>
  render(
    <MemoryRouter initialEntries={entries} initialIndex={initialIndex}>
      <Routes>
        <Route path="*" element={<Shell />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  document.title = "Samverse";
  document.body.focus();
});

describe("RouteEffects", () => {
  it("sets the title on first load without moving focus", () => {
    renderAt(["/"]);

    expect(document.title).toBe("Samverse");
    expect(screen.getByRole("main")).not.toHaveFocus();
  });

  it("moves focus to main and updates the title on push navigation", () => {
    renderAt(["/"]);

    fireEvent.click(screen.getByRole("link", { name: "Cart link" }));

    expect(document.title).toBe("Your cart | Samverse");
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("leaves focus alone for hash targets", () => {
    renderAt(["/"]);

    fireEvent.click(screen.getByRole("link", { name: "Personal link" }));

    expect(document.title).toBe("Edit profile | Samverse");
    expect(screen.getByRole("main")).not.toHaveFocus();
  });

  it("skips focus on back navigation", () => {
    renderAt(["/", "/cart"], 1);
    expect(document.title).toBe("Your cart | Samverse");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(document.title).toBe("Samverse");
    expect(screen.getByRole("main")).not.toHaveFocus();
  });
});
