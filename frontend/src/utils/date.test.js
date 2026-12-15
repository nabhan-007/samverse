import { describe, expect, it } from "vitest";
import { formatDate, formatDatePadded, formatDateTime } from "./date";

// Local-time constructors keep the expected day independent of the test machine's timezone.
const jan5 = new Date(2026, 0, 5, 14, 30);

describe("date formatting", () => {
  it("formats a day without padding", () => {
    expect(formatDate(jan5)).toBe("5 Jan 2026");
  });

  it("pads the day to two digits", () => {
    expect(formatDatePadded(jan5)).toBe("05 Jan 2026");
  });

  it("formats date and time together", () => {
    expect(formatDateTime(new Date(2026, 11, 15, 0, 0))).toBe("15 Dec, 12:00 am");
  });
});
