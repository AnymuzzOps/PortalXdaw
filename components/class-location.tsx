'use client'

import dynamic from 'next/dynamic'
import { MapPin, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Result, Point, Suggestion } from '../lib/class-geocoding'
import styles from './class-location.module.css'

const ClassMap = dynamic(() => import('./class-map'), {
  ssr: false, loading: () => <small role="status">Cargando mapa…</small>,
})

type Place = { modality: string; location: string; latitude?: number | null; longitude?: number | null }

const messages = {
  session: 'Vuelve a iniciar sesión para buscar direcciones.',
  invalid: 'Revisa la dirección e incluye una comuna de Chile.',
  limited: 'Espera antes de volver a buscar o selecciona la ubicación en el mapa.',
  timeout: 'La búsqueda demoró demasiado. Puedes seleccionar el punto manualmente.',
  network: 'No se pudo conectar con Photon. Puedes usar el mapa manualmente.',
  provider: 'Photon no pudo responder. Puedes escribir la dirección y seleccionar el punto en el mapa.',
}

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
  const addressPoint = useRef(point)
  const request = useRef<AbortController | null>(null)
  const nextLookup = useRef(0)
  const cache = useRef(new Map<string, { expires: number; places: Suggestion[] }>())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    request.current?.abort()
    if (timer.current) clearTimeout(timer.current)
  }, [])

  // A late response must never overwrite a newer address or a manual selection.
  function clearSearch() {
    request.current?.abort()
    if (timer.current) clearTimeout(timer.current)
    setBusy(false)
    setResults([])
    setMessage('')
  }

  async function lookup(value: string | Point) {
    const controller = new AbortController()
    request.current = controller
    nextLookup.current = Date.now() + 2100
    const reverse = typeof value !== 'string'
    setBusy(true)
    try {
      const response = await fetch('/portal/geocoding', {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Class-Location': '1' },
        body: JSON.stringify(value),
      })
      if (!response.ok) throw new Error('Geocoding request failed')
      const result: Result = await response.json()
      if (controller.signal.aborted) return
      if (reverse) {
        if ('error' in result) return setMessage(messages[result.error] + ' Se conservó el marcador.')
        const nearest = result.places[0]
        if (nearest) {
          addressPoint.current = value
          setAddress(nearest.address)
          setVerified(false)
          setMessage('Dirección aproximada del marcador. Revísala antes de guardar.')
        } else {
          setMessage('Marcador conservado. No se encontró una dirección cercana. Revísala manualmente.')
        }
      } else if ('error' in result) setMessage(messages[result.error])
      else {
        if (cache.current.size >= 40) cache.current.clear()
        cache.current.set(value.toLowerCase(), { expires: Date.now() + 300000, places: result.places })
        showResults(result.places)
      }
    } catch {
      if (!controller.signal.aborted) setMessage('No se pudo contactar con el portal. Puedes ajustar la ubicación manualmente.')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function showResults(places: Suggestion[]) {
    setResults(places)
    if (!places.length) setMessage('Sin coincidencias en Chile. Añade la comuna y la ciudad o usa el mapa.')
  }

  function search(text: string, automatic = false) {
    if (!automatic && busy) return
    clearSearch()
    const query = text.trim().replace(/\s+/g, ' ')
    if (query.length < 3) {
      if (!automatic) setMessage('Escribe al menos tres caracteres para buscar.')
      return
    }
    const cached = cache.current.get(query.toLowerCase())
    if (cached && cached.expires > Date.now()) return showResults(cached.places)
    const delay = Math.max(automatic ? 600 : 0, nextLookup.current - Date.now())
    timer.current = setTimeout(() => void lookup(query), delay)
  }

  function placePin(position: Point, fromSearch = false) {
    clearSearch()
    const updated = { lat: Number(position.lat.toFixed(7)), lng: Number(position.lng.toFixed(7)) }
    setSuggested(fromSearch)
    setPoint(updated)
    setVerified(false)
    // Keep the entered street number when fine-tuning the entrance. For larger
    // moves only look up the final drop, without snapping to the nearest road.
    if (fromSearch || !addressPoint.current) addressPoint.current = updated
    const origin = addressPoint.current
    const distance = Math.hypot(updated.lat - origin.lat,
      (updated.lng - origin.lng) * Math.cos(updated.lat * Math.PI / 180)) * 111320
    if (!fromSearch && (!address.trim() || distance > 75)) {
      setMessage('Buscando la dirección del marcador…')
      timer.current = setTimeout(() => void lookup(updated), 2100)
    }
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
              if (event.target.value.trim().replace(/\s+/g, ' ').toLowerCase() !== address.trim().replace(/\s+/g, ' ').toLowerCase()) {
                search(event.target.value, true)
              }
              addressPoint.current = event.target.value.trim() ? point : null
              setAddress(event.target.value)
              setVerified(false)
              if (!event.target.value.trim()) setPoint(null)
            }} onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                search(address)
              }
            }} />
        </label>
        <button type="button" className="button secondary" disabled={busy} onClick={() => search(address)}>
          <Search size={16} aria-hidden="true" />{busy ? 'Buscando…' : 'Buscar'}
        </button>
      </div>
      <small>Dirección pública obligatoria. Photon busca direcciones en Chile y puntos del mapa · © <a className={styles.credit} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>.</small>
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
          addressPoint.current = null
          setPoint(null)
          setVerified(false)
        }}>Quitar marcador</button>}
      </div>
      {open && <ClassMap centerSelection={suggested} point={point} onPick={placePin} />}
      {point && <>
        <input type="hidden" name="latitude" value={point.lat} />
        <input type="hidden" name="longitude" value={point.lng} />
        <label className="check"><input type="checkbox" required name="verified" checked={verified}
          onChange={event => {
            clearSearch()
            if (event.target.checked) addressPoint.current = point
            setVerified(event.target.checked)
          }} /> Verifiqué que el marcador corresponde a la dirección pública.</label>
      </>}
    </div>}
  </>
}
