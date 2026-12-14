import 'leaflet/dist/leaflet.css';
import { latLngBounds } from 'leaflet';
import { useEffect, useMemo } from 'react';
import { Circle, CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { Presences } from '../lib/api';

const BELGIQUE: [number, number] = [50.64, 4.67];
const VERT = '#10b981';
const GRIS = '#94a3b8';
const BLEU = '#1F6BFF';

/** Fits the view to every site once, when the set of sites changes (not on each 30 s refresh). */
function Cadrer({ points }: { points: [number, number][] }) {
  const map = useMap();
  const cle = points.map((p) => p.join(',')).join(';');
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) map.setView(points[0]!, 16);
    else map.fitBounds(latLngBounds(points), { padding: [40, 40], maxZoom: 16 });
  }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/**
 * Live map: every located site (green with a head count when someone is IN, grey otherwise) and,
 * for each person IN, a blue dot where they clocked in. No tracking: that is the only position sent.
 */
export function CartePresences({ data, selection, onSelection }: { data: Presences; selection: string | null; onSelection: (chantierId: string | null) => void }) {
  const personnes = useMemo(() => data.chantiers.flatMap((c) => c.presents.map((p) => ({ ...p, chantierId: c.id }))), [data]);
  const points = data.carte.map((s) => [s.latitude, s.longitude] as [number, number]);
  return (
    <MapContainer center={BELGIQUE} zoom={8} className="h-[460px] w-full rounded-row" scrollWheelZoom={false}>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
      <Cadrer points={points} />
      {data.carte.map((s) => {
        const couleur = s.presents > 0 ? VERT : GRIS;
        const choisi = selection === s.id;
        return (
          <Circle
            key={s.id}
            center={[s.latitude, s.longitude]}
            radius={s.rayonMetres}
            pathOptions={{ color: couleur, fillColor: couleur, fillOpacity: choisi ? 0.35 : 0.18, weight: choisi ? 4 : 2 }}
            eventHandlers={{ click: () => onSelection(choisi ? null : s.id) }}
          >
            <Tooltip permanent direction="top" offset={[0, -8]} className="!rounded-lg !px-2 !py-1 !text-[12px] !font-semibold">
              {s.nom} · {s.presents} présent{s.presents > 1 ? 's' : ''}
            </Tooltip>
          </Circle>
        );
      })}
      {personnes.map((p) => (
        <CircleMarker
          key={p.intervenantId}
          center={[p.latitude, p.longitude]}
          radius={7}
          pathOptions={{ color: '#ffffff', fillColor: BLEU, fillOpacity: 1, weight: 2 }}
          eventHandlers={{ click: () => onSelection(p.chantierId) }}
        >
          <Tooltip direction="right" offset={[8, 0]}>
            {p.prenom} {p.nom} · {p.employeur}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
