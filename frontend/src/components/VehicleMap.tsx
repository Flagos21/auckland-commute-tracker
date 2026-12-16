import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import type { Vehicle } from "../api/client";

const AUCKLAND_CBD: [number, number] = [-36.8485, 174.7633];

export function VehicleMap({ vehicles }: { vehicles: Vehicle[] }) {
  return (
    <MapContainer center={AUCKLAND_CBD} zoom={12} className="map">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {vehicles.map((v) => (
        <CircleMarker
          key={v.vehicle_id}
          center={[v.latitude, v.longitude]}
          radius={6}
          pathOptions={{ color: "#0b6e4f", fillOpacity: 0.8 }}
        >
          <Popup>
            <strong>{v.route_id ?? "Unknown route"}</strong>
            <br />
            {v.label ?? v.vehicle_id}
            {v.speed_kmh != null && <> · {v.speed_kmh} km/h</>}
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
