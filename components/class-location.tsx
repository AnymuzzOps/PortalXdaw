'use client'

import { useState } from 'react'

type Place = { modality: string; location: string; latitude?: number | null; longitude?: number | null }

export function ClassLocation({ initial }: { initial?: Place }) {
  const [online, setOnline] = useState(initial?.modality === 'online')
  const [lat, setLat] = useState(initial?.latitude?.toString() ?? '')
  const [lon, setLon] = useState(initial?.longitude?.toString() ?? '')
  const [verified, setVerified] = useState(initial?.latitude != null && initial.longitude != null)
  const paired = lat && lon && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180
  return <>
    <label>Modalidad<select name="modality" defaultValue={initial?.modality} onChange={e => setOnline(e.target.value === 'online')}>
      <option value="presencial">Presencial</option><option value="online">Online</option>
    </select></label>
    <label className="wide">{online ? 'Ubicación privada' : 'Dirección pública · obligatoria'}
      <input name="location" required={!online} maxLength={200} defaultValue={initial?.location} onChange={() => setVerified(false)} />
    </label>
    {initial && 'latitude' in initial && <input type="hidden" name="map_fields" value="1" />}
    {!online && <>
      <label>Latitud opcional<input type="number" step="any" min="-90" max="90" name="latitude" value={lat}
        required={!!lon} onChange={e => { setLat(e.target.value); setVerified(false) }} /></label>
      <label>Longitud opcional<input type="number" step="any" min="-180" max="180" name="longitude" value={lon}
        required={!!lat} onChange={e => { setLon(e.target.value); setVerified(false) }} /></label>
      <p className="wide">Usa coordenadas decimales del lugar de la clase. Deja ambos campos vacíos para omitir el marcador.{' '}
        <a target="_blank" rel="noopener noreferrer" href={paired
          ? `https://www.openstreetmap.org/?mlat=${Number(lat)}&mlon=${Number(lon)}#map=18/${Number(lat)}/${Number(lon)}`
          : 'https://www.openstreetmap.org/'}>Verificar en OpenStreetMap ↗</a></p>
      {(lat || lon) && <label className="check wide"><input type="checkbox" required name="verified" checked={verified}
        onChange={e => setVerified(e.target.checked)} /> Verifiqué que el marcador corresponde a la dirección pública.</label>}
    </>}
  </>
}
