import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'
import LineupForm from './LineupForm'
import AdminPanel from './AdminPanel'
import Leaderboard from './Leaderboard'

const ENABLE_ADS = false

function AdSlot({ label = 'Spazio banner' }) {
  if (!ENABLE_ADS) return null
  return (
    <div
      style={{
        border: '1px dashed #9ca3af',
        borderRadius: 8,
        padding: 12,
        textAlign: 'center',
        fontSize: 12,
        color: '#6b7280',
        margin: '16px 0',
      }}
    >
      {label}
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)

  const [championships, setChampionships] = useState([])
  const [selectedChampId, setSelectedChampId] = useState(null)
  const [rallies, setRallies] = useState([])
  const [loadingRallies, setLoadingRallies] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  const [authMode, setAuthMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [alias, setAlias] = useState('')
  const [authBusy, setAuthBusy] = useState(false)

  const [editingAlias, setEditingAlias] = useState(false)
  const [newAlias, setNewAlias] = useState('')
  const [aliasBusy, setAliasBusy] = useState(false)

  const [statusMsg, setStatusMsg] = useState(null)
  const [error, setError] = useState(null)

  const selectedChampionship = useMemo(
    () => championships.find((c) => c.id === selectedChampId) || null,
    [championships, selectedChampId]
  )

  const activeRally = useMemo(() => {
    if (!rallies.length) return null
    return rallies.find((r) => r.status !== 'completed') || rallies[0]
  }, [rallies])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session || null)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null)
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session?.user) {
      setProfile(null)
      return
    }

    let active = true
    async function loadProfile() {
      const { data, error: err } = await supabase
        .from('profiles')
        .select('id, alias, email, is_admin, created_at')
        .eq('id', session.user.id)
        .maybeSingle()

      if (!active) return
      if (err) {
        setError(err.message)
        return
      }

      if (data) {
        setProfile(data)
      } else {
        const fallbackAlias =
          session.user.user_metadata?.alias ||
          session.user.email?.split('@')[0] ||
          'pilota'

        const { data: inserted, error: insertErr } = await supabase
          .from('profiles')
          .insert({
            id: session.user.id,
            alias: fallbackAlias,
            email: session.user.email,
          })
          .select('id, alias, email, is_admin, created_at')
          .single()

        if (!active) return
        if (insertErr) setError(insertErr.message)
        else setProfile(inserted)
      }
    }

    loadProfile()
    return () => {
      active = false
    }
  }, [session])

  useEffect(() => {
    let active = true
    async function loadChampionships() {
      const { data, error: err } = await supabase
        .from('championships')
        .select('*')
        .order('id', { ascending: true })

      if (!active) return
      if (err) {
        setError(err.message)
      } else {
        const list = data || []
        setChampionships(list)
        if (list.length > 0) {
          setSelectedChampId((prev) => prev ?? list[0].id)
        }
      }
    }

    loadChampionships()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!selectedChampId || !selectedChampionship?.season_year) return
    let active = true

    async function loadRallies() {
      setLoadingRallies(true)
      const { data, error: err } = await supabase
        .from('rallies')
        .select('*')
        .eq('championship_id', selectedChampId)
        .eq('season_year', selectedChampionship.season_year)
        .order('rally_date', { ascending: true, nullsFirst: false })

      if (!active) return
      setLoadingRallies(false)

      if (err) {
        setError(err.message)
        setRallies([])
      } else {
        setRallies(data || [])
      }
    }

    loadRallies()
    return () => {
      active = false
    }
  }, [selectedChampId, selectedChampionship?.season_year, refreshKey])

  async function handleAuthSubmit(e) {
    e.preventDefault()
    setError(null)
    setStatusMsg(null)
    setAuthBusy(true)

    try {
      if (authMode === 'signup') {
        const cleanAlias = alias.trim()
        if (!cleanAlias) {
          setError('Inserisci un alias giocatore.')
          return
        }

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { alias: cleanAlias } },
        })
        if (signUpErr) throw signUpErr

        if (data.user && data.session) {
          await supabase.from('profiles').upsert({
            id: data.user.id,
            alias: cleanAlias,
            email: data.user.email,
          })
          setStatusMsg('Registrazione completata!')
        } else {
          setStatusMsg('Registrazione inviata: controlla la tua email per confermare l’account.')
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email,
          password,
        })
        if (signInErr) throw signInErr
        setStatusMsg('Accesso effettuato!')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleSaveAlias(e) {
    e.preventDefault()
    const clean = newAlias.trim()
    if (!clean || !session?.user) return
    setAliasBusy(true)
    setError(null)
    setStatusMsg(null)

    const { data, error: err } = await supabase
      .from('profiles')
      .update({ alias: clean })
      .eq('id', session.user.id)
      .select('id, alias, email, is_admin, created_at')
      .single()

    setAliasBusy(false)
    if (err) {
      setError(err.message)
    } else {
      setProfile(data)
      setEditingAlias(false)
      setStatusMsg('Alias aggiornato!')
      setRefreshKey((k) => k + 1)
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    setStatusMsg('Disconnesso.')
  }

  return (
    <div style={{ fontFamily: 'sans-serif', maxWidth: 920, margin: '28px auto', padding: '0 16px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderBottom: '1px solid #e5e7eb', paddingBottom: 14 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 26 }}>Fantarally</h1>
          <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 13 }}>WRC • ERC • CIAR</p>
        </div>

        {session ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {!editingAlias ? (
              <span style={{ fontSize: 14 }}>
                Ciao, <strong>{profile?.alias || session.user.email}</strong>
                {profile?.is_admin ? ' (Admin)' : ''}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setNewAlias(profile?.alias || '')
                    setEditingAlias(true)
                  }}
                  style={{ fontSize: 11, padding: '2px 6px', cursor: 'pointer', marginLeft: 4 }}
                >
                  Modifica alias
                </button>
              </span>
            ) : (
              <form onSubmit={handleSaveAlias} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="text"
                  value={newAlias}
                  onChange={(e) => setNewAlias(e.target.value)}
                  placeholder="Nuovo alias"
                  required
                  style={{ padding: '4px 6px', fontSize: 13 }}
                />
                <button type="submit" disabled={aliasBusy} style={{ fontSize: 12, padding: '4px 8px', cursor: 'pointer' }}>
                  {aliasBusy ? '...' : 'Salva'}
                </button>
                <button type="button" onClick={() => setEditingAlias(false)} style={{ fontSize: 12, padding: '4px 8px', cursor: 'pointer' }}>
                  Annulla
                </button>
              </form>
            )}
            <button onClick={handleLogout} style={{ padding: '6px 12px', cursor: 'pointer' }}>
              Esci
            </button>
          </div>
        ) : (
          <span style={{ fontSize: 13, color: '#6b7280' }}>Non connesso</span>
        )}
      </header>

      <AdSlot label="Banner superiore (disattivato in test)" />

      {error && (
        <div style={{ background: '#fee2e2', color: '#991b1b', padding: 10, borderRadius: 6, marginTop: 14 }}>
          Errore: {error}
        </div>
      )}
      {statusMsg && (
        <div style={{ background: '#dcfce7', color: '#166534', padding: 10, borderRadius: 6, marginTop: 14 }}>
          {statusMsg}
        </div>
      )}

      <nav style={{ display: 'flex', gap: 8, marginTop: 20, flexWrap: 'wrap' }}>
        {championships.map((c) => {
          const isActive = c.id === selectedChampId
          return (
            <button
              key={c.id}
              onClick={() => setSelectedChampId(c.id)}
              style={{
                padding: '8px 14px',
                borderRadius: 6,
                border: isActive ? '2px solid #111827' : '1px solid #d1d5db',
                background: isActive ? '#111827' : '#ffffff',
                color: isActive ? '#ffffff' : '#111827',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              {c.name}
            </button>
          )
        })}
      </nav>

      <section style={{ marginTop: 20, border: '1px solid #e5e7eb', borderRadius: 8, padding: 16 }}>
        {selectedChampionship ? (
          <>
            <h2 style={{ marginTop: 0 }}>
              {selectedChampionship.name} — Stagione {selectedChampionship.season_year}
            </h2>
            <p style={{ margin: '0 0 12px', color: '#4b5563', fontSize: 14 }}>
              Scarti a fine stagione: <strong>{selectedChampionship.drop_worst_count}</strong>
            </p>

            <h3 style={{ marginBottom: 8 }}>Rally del campionato</h3>
            {loadingRallies ? (
              <p style={{ color: '#6b7280' }}>Caricamento rally...</p>
            ) : rallies.length === 0 ? (
              <p style={{ color: '#6b7280' }}>Nessun rally ancora inserito per questo campionato.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {rallies.map((r) => (
                  <li key={r.id}>
                    <strong>{r.name || r.title || `Rally #${r.id}`}</strong>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p style={{ color: '#6b7280' }}>Caricamento campionati...</p>
        )}
      </section>

      {session && activeRally && (
        <LineupForm
          rally={activeRally}
          user={session.user}
        />
      )}

      {championships.length > 0 && (
        <Leaderboard
          key={refreshKey}
          championships={championships}
          currentUserId={session?.user?.id}
        />
      )}

      {profile?.is_admin && championships.length > 0 && (
        <AdminPanel
          championships={championships}
          onImported={() => setRefreshKey((k) => k + 1)}
        />
      )}

      {!session && (
        <section style={{ marginTop: 24, border: '1px solid #e5e7eb', borderRadius: 8, padding: 16, maxWidth: 420 }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              style={{ flex: 1, padding: '6px 10px', cursor: 'pointer', fontWeight: authMode === 'login' ? 700 : 400 }}
            >
              Accedi
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('signup')}
              style={{ flex: 1, padding: '6px 10px', cursor: 'pointer', fontWeight: authMode === 'signup' ? 700 : 400 }}
            >
              Registrati
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} style={{ display: 'grid', gap: 10 }}>
            {authMode === 'signup' && (
              <input
                type="text"
                placeholder="Alias giocatore"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                required
                style={{ padding: 8 }}
              />
            )}
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={{ padding: 8 }}
            />
            <input
              type="password"
              placeholder="Password (min. 6 caratteri)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              style={{ padding: 8 }}
            />
            <button
              type="submit"
              disabled={authBusy}
              style={{
                padding: '8px 12px',
                background: '#111827',
                color: '#fff',
                border: 'none',
                borderRadius: 6,
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              {authBusy ? 'Attendere...' : authMode === 'signup' ? 'Crea account' : 'Entra'}
            </button>
          </form>
        </section>
      )}
    </div>
  )
}