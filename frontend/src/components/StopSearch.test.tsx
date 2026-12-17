import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StopSearch } from "./StopSearch";

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

function mockPosition(ok = true) {
  vi.stubGlobal("navigator", {
    ...navigator,
    geolocation: {
      getCurrentPosition: (success: PositionCallback, failure: PositionErrorCallback) =>
        ok
          ? success({ coords: { latitude: -36.85, longitude: 174.76 } } as GeolocationPosition)
          : failure({ code: 1 } as GeolocationPositionError),
    },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("StopSearch", () => {
  it("tells same-name stops apart by destination and routes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        json([
          { stop_id: "a", code: "4770", name: "Brian Crescent", latitude: 0, longitude: 0, routes: ["22N"], headsigns: ["Britomart"] },
          { stop_id: "b", code: "4777", name: "Brian Crescent", latitude: 0, longitude: 0, routes: ["22N"], headsigns: ["New Lynn"] },
        ]),
      ),
    );
    render(<StopSearch onPick={vi.fn()} debounceMs={0} />);
    await userEvent.type(screen.getByLabelText("Search stops"), "bri");
    expect(await screen.findByText("towards Britomart")).toBeInTheDocument();
    expect(screen.getByText("towards New Lynn")).toBeInTheDocument();
  });

  it("lists stops near the user, nearest first, and reports the position", async () => {
    mockPosition();
    const fetchMock = vi.fn().mockResolvedValue(
      json([{ stop_id: "a", code: "1", name: "Corner Stop", latitude: 0, longitude: 0, distance_m: 120 }]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onLocate = vi.fn();
    const onPick = vi.fn();
    render(<StopSearch onPick={onPick} onLocate={onLocate} />);

    await userEvent.click(screen.getByRole("button", { name: "Stops near me" }));
    expect(onLocate).toHaveBeenCalledWith(-36.85, 174.76);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/stops/nearby?lat=-36.85&lon=174.76");
    await userEvent.click(await screen.findByRole("option", { name: /Corner Stop/ }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ stop_id: "a" }));
  });

  it("explains what to do when there is nothing nearby", async () => {
    mockPosition();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json([])));
    render(<StopSearch onPick={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Stops near me" }));
    expect(await screen.findByText(/No stops within 1 km/)).toBeInTheDocument();
  });

  it("handles a denied location permission", async () => {
    mockPosition(false);
    render(<StopSearch onPick={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Stops near me" }));
    expect(screen.getByText(/Location isn't available/)).toBeInTheDocument();
  });
});
