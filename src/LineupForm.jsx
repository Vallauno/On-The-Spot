import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'

export default function LineupForm({ rally, user, onSaved }) {
  const [entries, setEntries] = useState([])
  const [loadingEntries, setLoadingEntries] = useState(true)
  const [s1, setS1] = useState('') // starter_1_id (x3)
  const [s2, setS2] = useState('') // starter_2_id (x2)
  const [s3, setS3] = useState('') // starter_3_id (x1)
  const [res, setRes] = useState('') // reserve_id
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [err, setErr] = useState(null)

  const lockDate = useMemo(
    () => (rally?.lock_at ? new Date(rally.lock_at) : null),
    [rally?.lock_at]
  )
  const isLocked = useMemo(() => {
    if (!rally) return true
    if (rally.status === 'completed') return true
    return lockDate ? Date.now() >= lockDate.getTime() : false
  }, [rally, lockDate])

  useEffect(() => {
    if (!rally?.id) return
    let active = true

    async function loadData() {
      setLoadingEntries(true)
      setErr(null)

      // 1. Iscritti reali del rally
      const { data: entryData, error: entryErr } = await supabase
        .from('rally_entries')
        .select('driver_id, car_number, car_model, drivers ( id, canonical_name )')
        .eq('rally_id', rally.id)

      if (entryErr) {
        if (active) setErr(entryErr.message)
      } else if (active) {
        const sorted = (entryData || [])
          .filter((e) => e.drivers?.id)
          .sort((a, b) => (Number(a.car_number) || 9999) - (Number(b.car_number) || 9999))
        setEntries(sorted)
      }

      // 2. Formazione attuale dell'utente per il campionato
      if (user?.id && rally?.championship_id) {
        const { data: existing } = await supabase
          .from('user_lineups')
          .select('starter_1_id, starter_2_id, starter_3_id, reserve_id')
          .eq('user_id', user.id)
          .eq('championship_id', rally.championship_id)
          .maybeSingle()

        if (active && existing) {
          setS1(existing.starter_1_id || '')
          setS2(existing.starter_2_id || '')
          setS3(existing.starter_3_id || '')
          setRes(existing.reserve_id || '')
        } else if (active) {
          setS1('')
          setS2('')
          setS3('')
          setRes('')
        }
      }

      if (active) setLoadingEntries(false)
    }

    loadData()
    return () => {
      active = false
    }
  }, [rally?.id, rally?.championship_id, user?.id])

  async function handleSave(e) {
    e.preventDefault()
    setMsg(null)
    setErr(null)

    const chosen = [s1, s2, s3, res].filter(Boolean)
    if (chosen.length < 4) {
      setErr('Devi selezionare tutti e 3 i titolari e la riserva.')
      return
    }
    if (new Set(chosen).size !== 4) {
      setErr('Non puoi scegliere lo stesso pilota più di una volta.')
      return
    }

    setBusy(true)
    try {
      const { error: saveErr } = await supabase.from('user_lineups').upsert(
        {
          user_id: user.id,
          championship_id: rally.championship_id,
          starter_1_id: s1,
          starter_2_id: s2,
          starter_3_id: s3,
          reserve_id: res,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,championship_id' }
      )
      if (saveErr) throw saveErr
      setMsg('Formazione salvata!')
      if (onSaved) onSaved()
    } catch (saveError) {
      setErr(saveError.message || 'Errore durante il salvataggio.')
    } finally {
      setBusy(false)
    }
  }

  if (!rally) return null

  const formatEntryLabel = (e) => {
    const num = e.car_number ? `#${e.car_number} ` : ''
    const car = e.car_model ? ` — ${e.car_model}` : ''
    return `${num}${e.drivers.canonical_name}${car}`
  }

  const renderSelect = (label, value, onChange) => (
    <label style={{ display: 'grid', gap: 4 }}>
      <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={isLocked || loadingEntries || entries.length === 0}
        required
        style={{ padding: 8, borderRadius: 6, border: '1px solid #d1d5db' }}
      >
        <option value="">-- Seleziona pilota --</option>
        {entries.map((entry) => (
          <option key={entry.driver_id} value={entry.driver_id}>
            {formatEntryLabel(entry)}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <section
      style={{
        border: '1px solid #e5e7eb',
        borderRadius: 8,
        padding: 16,
        background: '#fff',
      }}
    >
      <h3 style={{ marginTop: 0, marginBottom: 6 }}>Formazione — {rally.name}</h3>

      {lockDate && (
        <p style={{ marginTop: 0, fontSize: 13, color: isLocked ? '#991b1b' : '#374151' }}>
          {isLocked
            ? `Formazioni chiuse (scadenza: ${lockDate.toLocaleString('it-IT')}).`
            : `Chiusura allo shakedown: ${lockDate.toLocaleString('it-IT')}`}
        </p>
      )}

      {!loadingEntries && entries.length === 0 && (
        <div
          style={{
            background: '#fef3c7',
            color: '#92400e',
            padding: 8,
            borderRadius: 6,
            marginBottom: 12,
            fontSize: 13,
          }}
        >
          Elenco iscritti non ancora pubblicato per questo rally.
        </div>
      )}

      {err && (
        <div style={{ background: '#fee2e2', color: '#991b1b', padding: 8, borderRadius: 6, marginBottom: 12 }}>
          {err}
        </div>
      )}
      {msg && (
        <div style={{ background: '#dcfce7', color: '#166534', padding: 8, borderRadius: 6, marginBottom: 12 }}>
          {msg}
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: 'grid', gap: 10 }}>
        {renderSelect('1° Pilota (×3)', s1, setS1)}
        {renderSelect('2° Pilota (×2)', s2, setS2)}
        {renderSelect('3° Pilota (×1)', s3, setS3)}
        {renderSelect('Riserva (entra solo su DNS)', res, setRes)}

        <button
          type="submit"
          disabled={isLocked || busy || entries.length === 0}
          style={{
            padding: '10px 14px',
            background: isLocked ? '#9ca3af' : '#111827',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            cursor: isLocked ? 'not-allowed' : 'pointer',
            fontWeight: 600,
          }}
        >
          {isLocked ? 'Formazione bloccata' : busy ? 'Salvataggio...' : 'Salva formazione'}
        </button>
      </form>
    </section>
  )
}