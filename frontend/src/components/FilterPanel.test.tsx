import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MODES } from "../lib/vehicles";
import { FilterPanel } from "./FilterPanel";

describe("FilterPanel", () => {
  it("shows counts, route name and toggles modes", async () => {
    const onToggleMode = vi.fn();
    render(
      <FilterPanel
        routes={[{ route_id: "906-210", short_name: "906", long_name: "Waiake", mode: "bus", active_vehicles: 4 }]}
        route="906"
        onRoute={vi.fn()}
        modes={new Set(MODES)}
        onToggleMode={onToggleMode}
        counts={{ bus: 4, train: 0, ferry: 0, other: 0 }}
        shown={4}
        showOutOfService={false}
        onShowOutOfService={vi.fn()}
        updatedAt={null}
      />,
    );
    expect(screen.getByText("Waiake")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bus/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: /Ferry/ }));
    expect(onToggleMode).toHaveBeenCalledWith("ferry");
  });
});
