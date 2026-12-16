import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Favorites } from "./Favorites";

afterEach(() => vi.unstubAllGlobals());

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

  it("saves a stop picked by name instead of a raw ID", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify([
            { stop_id: "7148-1", code: "7148", name: "Britomart Train Station", latitude: -36.8, longitude: 174.7 },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    const onAdd = vi.fn().mockResolvedValue(undefined);
    render(<Favorites favorites={[]} alerts={[]} onAdd={onAdd} onDelete={vi.fn()} />);

    await userEvent.type(screen.getByLabelText("Search stops"), "brito");
    await userEvent.click(await screen.findByRole("option", { name: /Britomart Train Station/ }));
    await userEvent.clear(screen.getByLabelText("Alert threshold (minutes)"));
    await userEvent.type(screen.getByLabelText("Alert threshold (minutes)"), "8");
    await userEvent.click(screen.getByRole("button", { name: "Save stop" }));

    expect(onAdd).toHaveBeenCalledWith("7148-1", "Britomart Train Station", 8);
  });
});
