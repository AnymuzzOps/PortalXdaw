'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Point } from '../lib/class-geocoding'
import styles from './class-location.module.css'

export default function ClassMap({ point, centerSelection, onPick }: {
  point: Point | null; centerSelection: boolean; onPick: (point: Point) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const [failed, setFailed] = useState(false)
  const initial = useRef(point)
  const pick = useEffectEvent((position: L.LatLng) => onPick(position.wrap()))

  useEffect(() => {
    const element = container.current!
    const view = L.map(element, {
      center: initial.current ?? [-33.45, -70.66], zoom: initial.current ? 16 : 11,
      scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false,
    })
    map.current = view
    view.attributionControl.setPrefix(false)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, updateWhenIdle: true, keepBuffer: 1,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).on('tileerror', () => setFailed(true)).on('tileload', () => setFailed(false)).addTo(view)
    view.on('click', event => pick(event.latlng))
    const resize = new ResizeObserver(() => view.invalidateSize({ animate: false }))
    resize.observe(element)
    return () => {
      resize.disconnect()
      view.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    const view = map.current
    if (!view || !point) return
    if (centerSelection || !view.getBounds().contains(point)) view.setView(point, 16, { animate: false })
    const pin = L.marker(point, {
      draggable: true, autoPan: true, title: 'Ubicación de la clase',
      icon: L.divIcon({ className: styles.pin, iconSize: [32, 40], iconAnchor: [16, 40] }),
    }).addTo(view)
    pin.on('dragend', () => pick(pin.getLatLng()))
    return () => { pin.remove() }
  }, [point, centerSelection])

  return <div className="stack">
    <small>Toca el mapa o arrastra el marcador. También puedes mover el mapa con las flechas y seleccionar el centro.</small>
    <div className={styles.frame}>
      <div className={styles.map} ref={container} role="region" aria-label="Mapa de la clase" />
      <span className={styles.center} aria-hidden="true" />
    </div>
    {failed && <small role="status">No se pudo cargar el mapa completo. Puedes guardar solo la dirección.</small>}
    <button type="button" className="button secondary" onClick={() => {
      if (map.current) onPick(map.current.getCenter().wrap())
    }}>Usar el centro del mapa</button>
  </div>
}
