import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Favorites } from "./Favorites";

describe("Favorites", () => {
  it("highlights stops with delay alerts", () => {
    render(
      <Favorites
        favorites={[
          { id: 1, stop_id: "7148-1", label: "Britomart", delay_alert_minutes: 5 },
          { id: 2, stop_id: "1315-4", label: "Newmarket", delay_alert_minutes: 5 },
        ]}
        alerts={[
          {
            favorite_id: 1,
            stop_id: "7148-1",
            label: "Britomart",
            threshold_minutes: 5,
            delays: [{ trip_id: "t", route_id: "NX1", stop_id: "7148-1", delay_seconds: 600 }],
          },
        ]}
        onAdd={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText("Running up to 10 min late")).toBeInTheDocument();
    expect(screen.getAllByText(/Running up to/)).toHaveLength(1);
  });
});
