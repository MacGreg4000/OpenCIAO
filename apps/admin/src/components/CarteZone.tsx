import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { Circle, CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';

const BELGIQUE: [number, number] = [50.64, 4.67];

function Clic({ onClic, actif }: { onClic: (lat: number, lng: number) => void; actif: boolean }) {
  useMapEvents({
    click: (e) => actif && onClic(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))),
  });
  return null;
}

function Recentrer({ centre }: { centre: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (centre) map.setView(centre, Math.max(map.getZoom(), 17));
  }, [centre?.[0], centre?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** OpenStreetMap map: click to place the site centre; the circle shows the clocking zone. */
export function CarteZone({ lat, lng, rayon, onChange, modifiable }: { lat: number | null; lng: number | null; rayon: number; onChange: (lat: number, lng: number) => void; modifiable: boolean }) {
  const centre: [number, number] | null = lat !== null && lng !== null ? [lat, lng] : null;
  return (
    <MapContainer center={centre ?? BELGIQUE} zoom={centre ? 17 : 8} className={`h-[420px] w-full rounded-row ${modifiable ? 'cursor-crosshair' : ''}`} scrollWheelZoom>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
      <Clic onClic={onChange} actif={modifiable} />
      <Recentrer centre={centre} />
      {centre && (
        <>
          <Circle center={centre} radius={rayon} pathOptions={{ color: '#1F6BFF', fillColor: '#1F6BFF', fillOpacity: 0.15, weight: 2 }} />
          <CircleMarker center={centre} radius={6} pathOptions={{ color: '#ffffff', fillColor: '#1F6BFF', fillOpacity: 1, weight: 2 }} />
        </>
      )}
    </MapContainer>
  );
}

/** Address -> coordinates with OpenStreetMap Nominatim (light use, on click only). */
export async function geocoder(adresse: string): Promise<{ lat: number; lng: number } | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=be,lu,fr,nl&q=${encodeURIComponent(adresse)}`;
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) return null;
  const [hit] = (await r.json()) as { lat: string; lon: string }[];
  return hit ? { lat: Number(Number(hit.lat).toFixed(6)), lng: Number(Number(hit.lon).toFixed(6)) } : null;
}
