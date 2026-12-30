import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'

const FINAL_POINTS_TABLE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]

function getFinalPoints(pos, status) {
  if (status !== 'FIN' || !pos || pos < 1) return 0
  return FINAL_POINTS_TABLE[pos - 1] || 0
}

function deriveItineraryUrl(anyEventUrl) {
  if (!anyEventUrl) return null
  const m = String(anyEventUrl).match(/(https?:\/\/[^/]+\/event\/[^/?#]+)/i)
  return m ? `${m[1]}/itinerary` : null
}

function normalizeIsoTimestamp(value) {
  if (!value) return null
  const s = String(value).trim()
  if (!s) return null
  // Se ha già un fuso orario (Z o +01:00) lo lasciamo così
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(s)) return s
  // Altrimenti trattiamo l'orario locale come Europe/Rome / ISO naive
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export default function AdminPanel({ championships, onImported }) {
  const [tab, setTab] = useState('season') // 'season' | 'itinerary' | 'entries' | 'final'
  const [championshipId, setChampionshipId] = useState(championships[0]?.id || 'wrc')
  const [rallies, setRallies] = useState([])
  const [selectedRallyId, setSelectedRallyId] = useState('')
  const [jsonText, setJsonText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [err, setErr] = useState(null)

  const selectedRally = useMemo(
    () => rallies.find((r) => String(r.id) === String(selectedRallyId)) || null,
    [rallies, selectedRallyId]
  )

  async function loadRalliesForChamp(champId) {
    const { data, error } = await supabase
      .from('rallies')
      .select(
        'id, name, rally_date, season_year, lock_at, status, ewrc_itinerary_url, ewrc_entry_url, ewrc_results_url, ewrc_stages_url'
      )
      .eq('championship_id', champId)
      .order('rally_date', { ascending: true, nullsFirst: false })

    if (!error) {
      const list = data || []
      setRallies(list)
      setSelectedRallyId((prev) =>
        list.some((r) => String(r.id) === String(prev)) ? prev : list[0]?.id || ''
      )
    }
  }

  useEffect(() => {
    loadRalliesForChamp(championshipId)
  }, [championshipId])

  async function ensureDriver(canonicalName) {
    const clean = canonicalName.trim()
    const { data: existing, error: selErr } = await supabase
      .from('drivers')
      .select('id')
      .eq('canonical_name', clean)
      .maybeSingle()

    if (selErr) throw selErr
    if (existing?.id) return existing.id

    const { data: inserted, error: insErr } = await supabase
      .from('drivers')
      .insert({ canonical_name: clean })
      .select('id')
      .single()

    if (insErr) throw insErr
    return inserted.id
  }

  async function importSeason() {
    const parsed = JSON.parse(jsonText)
    const list = Array.isArray(parsed) ? parsed : parsed.rallies
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error('Il JSON della stagione deve contenere una lista "rallies" non vuota.')
    }

    const seasonUrl = parsed.source_url || null
    const champYear = championships.find((c) => c.id === championshipId)?.season_year
    let count = 0

    for (const r of list) {
      const name = String(r.name || '').trim()
      if (!name) continue

      const isoStart = r.start_date
        ? `${r.start_date}T08:00:00Z`
        : new Date().toISOString()

      const seasonYear = Number(
        r.season_year ||
          parsed.season_year ||
          (r.start_date ? String(r.start_date).slice(0, 4) : null) ||
          champYear ||
          new Date().getFullYear()
      )

      const itineraryUrl =
        r.ewrc_itinerary_url ||
        deriveItineraryUrl(r.ewrc_entry_url || r.ewrc_results_url || r.ewrc_stages_url)

      const { data: existing, error: selErr } = await supabase
        .from('rallies')
        .select('id, status')
        .eq('championship_id', championshipId)
        .eq('name', name)
        .maybeSingle()

      if (selErr) throw selErr

      if (existing?.id) {
        const { error: updErr } = await supabase
          .from('rallies')
          .update({
            rally_date: r.start_date || null,
            season_year: Number.isNaN(seasonYear) ? null : seasonYear,
            ewrc_season_url: seasonUrl,
            ewrc_itinerary_url: itineraryUrl,
            ewrc_entry_url: r.ewrc_entry_url || null,
            ewrc_results_url: r.ewrc_results_url || null,
            ewrc_stages_url: r.ewrc_stages_url || null,
          })
          .eq('id', existing.id)
        if (updErr) throw updErr
      } else {
        const { error: insErr } = await supabase.from('rallies').insert({
          championship_id: championshipId,
          name,
          start_at: isoStart,
          lock_at: isoStart,
          rally_date: r.start_date || null,
          season_year: Number.isNaN(seasonYear) ? null : seasonYear,
          status: 'upcoming',
          source_url: r.ewrc_results_url || seasonUrl,
          ewrc_season_url: seasonUrl,
          ewrc_itinerary_url: itineraryUrl,
          ewrc_entry_url: r.ewrc_entry_url || null,
          ewrc_results_url: r.ewrc_results_url || null,
          ewrc_stages_url: r.ewrc_stages_url || null,
        })
        if (insErr) throw insErr
      }
      count++
    }

    await loadRalliesForChamp(championshipId)
    setMsg(`Stagione aggiornata: ${count} rally salvati con date, anno e link eWRC.`)
  }

  async function importItinerary() {
    if (!selectedRallyId) throw new Error('Seleziona un rally.')
    const parsed = JSON.parse(jsonText)
    const stages = Array.isArray(parsed.stages) ? parsed.stages : []

    const lockIso = normalizeIsoTimestamp(parsed.lock_at || parsed.shakedown?.iso)
    const rallyUpdate = {}
    if (lockIso) {
      rallyUpdate.lock_at = lockIso
      rallyUpdate.start_at = lockIso
    }
    if (parsed.source_url) {
      rallyUpdate.ewrc_itinerary_url = parsed.source_url
    }

    if (Object.keys(rallyUpdate).length > 0) {
      const { error: updErr } = await supabase
        .from('rallies')
        .update(rallyUpdate)
        .eq('id', selectedRallyId)
      if (updErr) throw updErr
    }

    let count = 0
    for (const s of stages) {
      const stageCode = String(s.code || '').trim().toUpperCase()
      if (!stageCode) continue

      const { error: stErr } = await supabase.from('rally_stages').upsert(
        {
          rally_id: selectedRallyId,
          day_number: s.day ?? null,
          stage_code: stageCode,
          stage_name: s.name || null,
          stage_date: s.date || null,
          stage_time: s.time || null,
          ewrc_stage_url: s.url || null,
        },
        { onConflict: 'rally_id,stage_code' }
      )
      if (stErr) throw stErr
      count++
    }

    await loadRalliesForChamp(championshipId)
    setMsg(
      `Itinerario salvato per "${selectedRally?.name}": ${count} PS registrate${
        lockIso ? ` | Lock-at impostato a ${new Date(lockIso).toLocaleString('it-IT')}` : ''
      }.`
    )
  }

  async function importEntries() {
    if (!selectedRallyId) throw new Error('Seleziona un rally.')
    const rows = JSON.parse(jsonText)
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('Il JSON iscritti deve essere un elenco non vuoto.')
    }

    let count = 0
    for (const row of rows) {
      const driverName = String(row.driver_name || '').trim()
      if (!driverName) continue
      const driverId = await ensureDriver(driverName)

      const { error: upErr } = await supabase.from('rally_entries').upsert(
        {
          rally_id: selectedRallyId,
          driver_id: driverId,
          car_number: row.car_number ? String(row.car_number) : null,
          crew_name: row.crew_name || null,
          car_model: row.car_model || null,
        },
        { onConflict: 'rally_id,driver_id' }
      )
      if (upErr) throw upErr
      count++
    }

    setMsg(`Importati ${count} iscritti per "${selectedRally?.name}".`)
  }

  async function importFinalResults() {
    if (!selectedRallyId) throw new Error('Seleziona un rally.')
    const rows = JSON.parse(jsonText)
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('Il JSON classifica finale deve essere un elenco non vuoto.')
    }

    let count = 0
    for (const row of rows) {
      const driverName = String(row.driver_name || '').trim()
      if (!driverName) continue

      const driverId = await ensureDriver(driverName)
      const status = row.status || 'FIN'
      const finalPoints = getFinalPoints(row.pos, status)
      const psPoints = Number(row.ps_points || 0)
      const dayPoints = Number(row.day_points || 0)

      const { error: resErr } = await supabase.from('rally_results').upsert(
        {
          rally_id: selectedRallyId,
          driver_id: driverId,
          status,
          ps_points: psPoints,
          day_points: dayPoints,
          final_points: finalPoints,
        },
        { onConflict: 'rally_id,driver_id' }
      )
      if (resErr) throw resErr
      count++
    }

    await supabase
      .from('rallies')
      .update({ status: 'completed' })
      .eq('id', selectedRallyId)

    const { data: updatedFormations, error: calcErr } = await supabase.rpc(
      'calculate_rally_scores',
      { p_rally_id: selectedRallyId }
    )
    if (calcErr) throw calcErr

    await loadRalliesForChamp(championshipId)
    setMsg(
      `Importati ${count} piloti per "${selectedRally?.name}". Rally segnato come completed e ${updatedFormations ?? 0} formazioni ricalcolate!`
    )
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setMsg(null)
    setErr(null)
    setBusy(true)
    try {
      if (tab === 'season') await importSeason()
      else if (tab === 'itinerary') await importItinerary()
      else if (tab === 'entries') await importEntries()
      else await importFinalResults()

      setJsonText('')
      if (onImported) onImported()
    } catch (importErr) {
      setErr(importErr.message || String(importErr))
    } finally {
      setBusy(false)
    }
  }

  const tabButtonStyle = (id) => ({
    padding: '7px 12px',
    borderRadius: 6,
    border: tab === id ? '2px solid #111827' : '1px solid #d1d5db',
    background: tab === id ? '#111827' : '#fff',
    color: tab === id ? '#fff' : '#111827',
    cursor: 'pointer',
    fontWeight: 600,
    fontSize: 13,
  })

  const itineraryLink =
    selectedRally?.ewrc_itinerary_url ||
    deriveItineraryUrl(selectedRally?.ewrc_entry_url || selectedRally?.ewrc_results_url)

  return (
    <section
      style={{
        marginTop: 24,
        border: '2px solid #111827',
        borderRadius: 8,
        padding: 16,
        background: '#f9fafb',
      }}
    >
      <h3 style={{ marginTop: 0 }}>Pannello Admin — Importa da eWRC</h3>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <button type="button" onClick={() => setTab('season')} style={tabButtonStyle('season')}>
          1. Stagione / Calendario
        </button>
        <button type="button" onClick={() => setTab('itinerary')} style={tabButtonStyle('itinerary')}>
          2. Itinerario &amp; Lock-at
        </button>
        <button type="button" onClick={() => setTab('entries')} style={tabButtonStyle('entries')}>
          3. Elenco Iscritti
        </button>
        <button type="button" onClick={() => setTab('final')} style={tabButtonStyle('final')}>
          4. Classifica Finale
        </button>
      </div>

      {err && (
        <div style={{ background: '#fee2e2', color: '#991b1b', padding: 8, borderRadius: 6, marginBottom: 12 }}>
          Errore: {err}
        </div>
      )}
      {msg && (
        <div style={{ background: '#dcfce7', color: '#166534', padding: 8, borderRadius: 6, marginBottom: 12 }}>
          {msg}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 10 }}>
        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Campionato</span>
          <select
            value={championshipId}
            onChange={(e) => setChampionshipId(e.target.value)}
            style={{ padding: 8, borderRadius: 6, border: '1px solid #d1d5db' }}
          >
            {championships.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        {tab !== 'season' && (
          <div style={{ display: 'grid', gap: 6 }}>
            <label style={{ display: 'grid', gap: 4 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>Rally</span>
              <select
                value={selectedRallyId}
                onChange={(e) => setSelectedRallyId(e.target.value)}
                required
                style={{ padding: 8, borderRadius: 6, border: '1px solid #d1d5db' }}
              >
                {rallies.length === 0 ? (
                  <option value="">Prima importa la stagione nel tab 1</option>
                ) : (
                  rallies.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.rally_date ? `${r.rally_date} — ` : ''}
                      {r.name} ({r.status})
                    </option>
                  ))
                )}
              </select>
            </label>

            {selectedRally && (
              <div style={{ display: 'flex', gap: 12, fontSize: 13, flexWrap: 'wrap', alignItems: 'center' }}>
                {tab === 'itinerary' && itineraryLink && (
                  <a href={itineraryLink} target="_blank" rel="noreferrer">
                    Apri Itinerario eWRC ↗
                  </a>
                )}
                {tab === 'itinerary' && selectedRally.lock_at && (
                  <span style={{ color: '#4b5563' }}>
                    Lock attuale: <strong>{new Date(selectedRally.lock_at).toLocaleString('it-IT')}</strong>
                  </span>
                )}
                {tab === 'entries' && selectedRally.ewrc_entry_url && (
                  <a href={selectedRally.ewrc_entry_url} target="_blank" rel="noreferrer">
                    Apri Iscritti eWRC ↗
                  </a>
                )}
                {tab === 'final' && selectedRally.ewrc_results_url && (
                  <a href={selectedRally.ewrc_results_url} target="_blank" rel="noreferrer">
                    Apri Classifica eWRC ↗
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        <label style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            {tab === 'season'
              ? 'JSON da Estrai Stagione'
              : tab === 'itinerary'
                ? 'JSON da Estrai Itinerario'
                : tab === 'entries'
                  ? 'JSON da Estrai Iscritti'
                  : 'JSON da Estrai eWRC (Classifica Finale)'}
          </span>
          <textarea
            rows={7}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            required
            placeholder={
              tab === 'season'
                ? '{"season_year":2026,"rallies":[...]}'
                : tab === 'itinerary'
                  ? '{"source_url":"...","lock_at":"2027-01-21T14:01:00","stages":[...]}'
                  : tab === 'entries'
                    ? '[{"car_number":"1","driver_name":"Ogier Sébastien",...}]'
                    : '[{"pos":1,"driver_name":"Andolfi Fabio","status":"FIN"}]'
            }
            style={{
              padding: 8,
              borderRadius: 6,
              border: '1px solid #d1d5db',
              fontFamily: 'monospace',
              fontSize: 12,
            }}
          />
        </label>

        <button
          type="submit"
          disabled={busy}
          style={{
            padding: '10px 14px',
            background: '#111827',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            cursor: 'pointer',
            fontWeight: 600,
          }}
        >
          {busy
            ? 'Salvataggio in corso...'
            : tab === 'season'
              ? 'Importa calendario stagione'
              : tab === 'itinerary'
                ? 'Salva itinerario e imposta lock-at'
                : tab === 'entries'
                  ? 'Importa elenco iscritti'
                  : 'Importa risultati e ricalcola classifica'}
        </button>
      </form>
    </section>
  )
}
