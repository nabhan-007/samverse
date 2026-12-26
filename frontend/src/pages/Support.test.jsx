import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import Support from "./Support";

describe("Support returns copy", () => {
  it("describes the live returns flow instead of the old demo denial", () => {
    render(
      <MemoryRouter>
        <Support />
      </MemoryRouter>,
    );

    expect(screen.queryByText(/Returns are not part of this demo/i)).toBeNull();
    expect(screen.getByText(/choose Return item.*at least 10 characters/is)).toBeInTheDocument();
    expect(screen.getByText(/admin approves or declines/i)).toBeInTheDocument();
    expect(screen.getByText(/marked returned and its stock is restocked/i)).toBeInTheDocument();
    expect(screen.getByText(/paid in cash or UPI when the order arrives/i)).toBeInTheDocument();
    expect(screen.getByText(/Support arranges the refund after the return is inspected/i)).toBeInTheDocument();
  });
});
