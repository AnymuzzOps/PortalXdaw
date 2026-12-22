'use client'

import dynamic from 'next/dynamic'
import { MapPin, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { searchPlaces, type Point, type Suggestion } from '../lib/class-geocoding'
import styles from './class-location.module.css'

const ClassMap = dynamic(() => import('./class-map'), {
  ssr: false, loading: () => <small role="status">Cargando mapa…</small>,
})

type Place = { modality: string; location: string; latitude?: number | null; longitude?: number | null }

export function ClassLocation({ initial }: { initial?: Place }) {
  const [online, setOnline] = useState(initial?.modality === 'online')
  const [privateLocation, setPrivateLocation] = useState(online ? initial?.location ?? '' : '')
  const [address, setAddress] = useState(!online ? initial?.location ?? '' : '')
  const [point, setPoint] = useState<Point | null>(initial?.latitude != null && initial.longitude != null
    ? { lat: initial.latitude, lng: initial.longitude } : null)
  const [verified, setVerified] = useState(!!point)
  const [open, setOpen] = useState(false)
  const [suggested, setSuggested] = useState(false)
  const [results, setResults] = useState<Suggestion[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  function clearSearch() {
    request.current?.abort()
    request.current = null
    setBusy(false)
    setResults([])
    setMessage('')
  }

  async function search() {
    if (busy) return
    clearSearch()
    if (address.trim().length < 4) {
      setMessage('Escribe al menos cuatro caracteres para buscar.')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const places = await searchPlaces(address.trim(), AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]))
      if (controller.signal.aborted) return
      if (!places) setMessage('Espera antes de volver a buscar o selecciona la ubicación en el mapa.')
      else if (!places.length) setMessage('Sin coincidencias. Añade la comuna y la ciudad o usa el mapa.')
      else setResults(places)
    } catch {
      if (!controller.signal.aborted) setMessage('Búsqueda no disponible. Puedes escribir la dirección y elegir un punto en el mapa.')
    } finally {
      if (request.current === controller) setBusy(false)
    }
  }

  function placePin(position: Point, fromSearch = false) {
    clearSearch()
    setSuggested(fromSearch)
    setPoint({ lat: Number(position.lat.toFixed(7)), lng: Number(position.lng.toFixed(7)) })
    setVerified(false)
  }

  return <>
    <label>Modalidad<select name="modality" value={online ? 'online' : 'presencial'} onChange={event => {
      clearSearch()
      setOnline(event.target.value === 'online')
    }}>
      <option value="presencial">Presencial</option><option value="online">Online</option>
    </select></label>
    {initial && 'latitude' in initial && <input type="hidden" name="map_fields" value="1" />}
    {online ? <label className="wide">Ubicación privada
      <input name="location" maxLength={200} value={privateLocation} onChange={event => setPrivateLocation(event.target.value)} />
    </label> : <div className="wide stack">
      <div className={styles.search}>
        <label>Dirección de la clase
          <input name="location" required maxLength={200} value={address} autoComplete="off"
            placeholder="Calle, número, comuna y ciudad" onChange={event => {
              clearSearch()
              setAddress(event.target.value)
              setVerified(false)
              if (!event.target.value.trim()) setPoint(null)
            }} onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void search()
              }
            }} />
        </label>
        <button type="button" className="button secondary" disabled={busy} onClick={search}>
          <Search size={16} aria-hidden="true" />{busy ? 'Buscando…' : 'Buscar'}
        </button>
      </div>
      <small>Dirección pública obligatoria. Al buscar, se envía a Photon · © <a className={styles.credit} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>.</small>
      <div role="status" className={styles.status}>{results.length ? 'Selecciona una sugerencia' : message}</div>
      {results.length > 0 && <ul className={styles.results}>
        {results.map(({ address: label, point: match }, index) => <li key={index}>
          <button type="button" onClick={() => {
            setAddress(label)
            placePin(match, true)
            setOpen(true)
          }}><MapPin size={16} aria-hidden="true" />{label}</button>
        </li>)}
      </ul>}
      <div className={styles.actions}>
        <button type="button" className="button secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
          <MapPin size={16} aria-hidden="true" />{open ? 'Ocultar mapa' : 'Seleccionar en el mapa'}
        </button>
        {point && <button type="button" className="button secondary" onClick={() => {
          clearSearch()
          setPoint(null)
          setVerified(false)
        }}>Quitar marcador</button>}
      </div>
      {open && <ClassMap centerSelection={suggested} point={point} onPick={placePin} />}
      {point && <>
        <input type="hidden" name="latitude" value={point.lat} />
        <input type="hidden" name="longitude" value={point.lng} />
        <label className="check"><input type="checkbox" required name="verified" checked={verified}
          onChange={event => setVerified(event.target.checked)} /> Verifiqué que el marcador corresponde a la dirección pública.</label>
      </>}
    </div>}
  </>
}
