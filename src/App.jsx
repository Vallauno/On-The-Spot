import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'
import LineupForm from './LineupForm'
import Leaderboard from './Leaderboard'

const ENABLE_ADS = false

function AdSlot({ slotId, label = 'Spazio sponsor / banner', style }) {
  if (!ENABLE_ADS) return null
  return (
    <div
      data-ad-slot={slotId}
      className="card"
      style={{
        padding: 12,
        textAlign: 'center',
        fontSize: 12,
        color: '#6b7280',
        background: '#f9fafb',
        ...style,
      }}
    >
      {label}
    </div>
  )
}

function getRallyPhase(rally) {
  if (!rally) return 'upcoming'
  if (rally.status === 'completed') return 'completed'
  if (rally.status === 'live') return 'live'
  if (rally.lock_at) {
    const lockMs = new Date(rally.lock_at).getTime()
    if (!Number.isNaN(lockMs) && Date.now() >= lockMs) {
      return 'live'
    }
  }
  return 'upcoming'
}

function buildEwrcLink(rally, phase) {
  if (!rally) return null
  if (phase === 'completed') {
    return rally.ewrc_results_url || rally.source_url || null
  }
  if (phase === 'live') {
    return rally.ewrc_stages_url || rally.source_url || null
  }
  return rally.source_url || rally.ewrc_entry_url || rally.ewrc_itinerary_url || null
}

function formatDateTime(value) {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function champKeyFromName(name = '') {
  const upper = String(name).toUpperCase()
  if (upper.includes('WRC')) return 'wrc'
  if (upper.includes('ERC')) return 'erc'
  if (upper.includes('CIAR')) return 'ciar'
  return 'default'
}

function champLabel(champ) {
  if (!champ) return 'Campionato'
  return champ.code || champ.name || 'Campionato'
}

export default function App() {
  const [session, setSession] = useState(null)
  const [authReady, setAuthReady] = useState(false)

  const [profile, setProfile] = useState(null)
  const [championships, setChampionships] = useState([])
  const [selectedChampId, setSelectedChampId] = useState(null)

  const [rallies, setRallies] = useState([])
  const [selectedRallyId, setSelectedRallyId] = useState(null)

  const [loadingInit, setLoadingInit] = useState(true)
  const [loadingRallies, setLoadingRallies] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [infoMsg, setInfoMsg] = useState('')

  const [showRules, setShowRules] = useState(false)
  const [showPrefs, setShowPrefs] = useState(false)
  const [prefBusy, setPrefBusy] = useState(false)

  // Auth form state
  const [authMode, setAuthMode] = useState('login') // 'login' | 'signup'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [alias, setAlias] = useState('')
  const [signupReminders, setSignupReminders] = useState(true)
  const [authBusy, setAuthBusy] = useState(false)

  const [leaderboardRefreshKey, setLeaderboardRefreshKey] = useState(0)

  const selectedChamp = useMemo(
    () => championships.find((c) => c.id === selectedChampId) || null,
    [championships, selectedChampId]
  )

  const selectedRally = useMemo(
    () => rallies.find((r) => r.id === selectedRallyId) || null,
    [rallies, selectedRallyId]
  )

  const champKey = useMemo(
    () => champKeyFromName(selectedChamp?.code || selectedChamp?.name || ''),
    [selectedChamp]
  )

  useEffect(() => {
    document.body.dataset.champ = champKey
    return () => {
      delete document.body.dataset.champ
    }
  }, [champKey])

  // Session listener
  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session || null)
      setAuthReady(true)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession || null)
      setAuthReady(true)
    })

    return () => {
      active = false
      listener?.subscription?.unsubscribe()
    }
  }, [])

  // Load profile when session changes
  useEffect(() => {
    let active = true

    async function loadProfile() {
      if (!session?.user?.id) {
        if (active) setProfile(null)
        return
      }
      const { data, error } = await supabase
        .from('profiles')
        .select('id, alias, email, is_admin, email_reminders_enabled, admin_reminders_enabled')
        .eq('id', session.user.id)
        .maybeSingle()

      if (!active) return
      if (error) {
        console.error('Errore caricamento profilo:', error)
        return
      }
      setProfile(data || null)
    }

    loadProfile()
    return () => {
      active = false
    }
  }, [session?.user?.id])

  // Load championships once
  useEffect(() => {
    let active = true

    async function loadChampionships() {
      setLoadingInit(true)
      setErrorMsg('')
      const { data, error } = await supabase
        .from('championships')
        .select('id, code, name, season, sort_order')
        .order('sort_order', { ascending: true })

      if (!active) return
      if (error) {
        setErrorMsg(`Errore caricamento campionati: ${error.message}`)
        setLoadingInit(false)
        return
      }

      const list = data || []
      setChampionships(list)
      if (list.length > 0) {
        setSelectedChampId((prev) => prev || list[0].id)
      }
      setLoadingInit(false)
    }

    loadChampionships()
    return () => {
      active = false
    }
  }, [])

  // Load rallies when championship changes
  useEffect(() => {
    let active = true

    async function loadRallies() {
      if (!selectedChampId) {
        setRallies([])
        setSelectedRallyId(null)
        return
      }

      setLoadingRallies(true)
      setErrorMsg('')

      const { data, error } = await supabase
        .from('rallies')
        .select(
          'id, championship_id, name, round_number, status, lock_at, source_url, ewrc_results_url, ewrc_stages_url, ewrc_entry_url, ewrc_itinerary_url'
        )
        .eq('championship_id', selectedChampId)
        .order('round_number', { ascending: true })

      if (!active) return
      if (error) {
        setErrorMsg(`Errore caricamento rally: ${error.message}`)
        setRallies([])
        setSelectedRallyId(null)
        setLoadingRallies(false)
        return
      }

      const list = data || []
      setRallies(list)

      if (list.length === 0) {
        setSelectedRallyId(null)
      } else {
        const currentStillExists = list.some((r) => r.id === selectedRallyId)
        if (!currentStillExists) {
          const preferred =
            list.find((r) => getRallyPhase(r) === 'live') ||
            list.find((r) => getRallyPhase(r) === 'upcoming') ||
            list[list.length - 1]
          setSelectedRallyId(preferred.id)
        }
      }

      setLoadingRallies(false)
    }

    loadRallies()
    return () => {
      active = false
    }
  }, [selectedChampId])

  async function handleAuthSubmit(e) {
    e.preventDefault()
    setErrorMsg('')
    setInfoMsg('')
    setAuthBusy(true)

    try {
      if (authMode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error
        setInfoMsg('Accesso effettuato.')
      } else {
        const cleanAlias = alias.trim()
        if (!cleanAlias) {
          throw new Error('Inserisci un alias / nickname.')
        }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              alias: cleanAlias,
              email_reminders_enabled: signupReminders,
            },
          },
        })
        if (error) throw error

        if (data?.user?.id) {
          await supabase
            .from('profiles')
            .upsert(
              {
                id: data.user.id,
                alias: cleanAlias,
                email: email.trim(),
                email_reminders_enabled: signupReminders,
              },
              { onConflict: 'id' }
            )
        }

        setInfoMsg(
          'Registrazione completata. Controlla la tua email (anche Spam / Posta indesiderata) per confermare l’account.'
        )
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Errore di autenticazione.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleSignOut() {
    setErrorMsg('')
    setInfoMsg('')
    setShowPrefs(false)
    await supabase.auth.signOut()
  }

  async function handleTogglePreference(field, nextValue) {
    if (!profile?.id) return
    setPrefBusy(true)
    setErrorMsg('')
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ [field]: nextValue })
        .eq('id', profile.id)
      if (error) throw error
      setProfile((prev) => (prev ? { ...prev, [field]: nextValue } : prev))
    } catch (err) {
      setErrorMsg(`Errore salvataggio preferenza: ${err.message}`)
    } finally {
      setPrefBusy(false)
    }
  }

  const userId = session?.user?.id || null
  const isLoggedIn = Boolean(userId)

  return (
    <div className="page">
      <header className="hero">
        <div className="hero-inner">
          <div>
            <div className="hero-kicker">FANTARALLY · 2027</div>
            <h1 className="hero-title">On-The-Spot</h1>
            <p className="hero-subtitle">
              Pronostici rally su WRC, ERC e CIAR con classifiche aggiornate e link diretti a eWRC-results.
            </p>
          </div>

          <div className="hero-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setShowRules(true)}>
              Regolamento
            </button>

            {isLoggedIn && (
              <>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setShowPrefs((v) => !v)}
                >
                  Email
                </button>
                <button type="button" className="btn btn-ghost" onClick={handleSignOut}>
                  Esci
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="container">
        {errorMsg && (
          <div className="alert alert-error" role="alert">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="alert alert-info" role="status">
            {infoMsg}
          </div>
        )}

        {isLoggedIn && showPrefs && profile && (
          <section className="card" style={{ marginBottom: 16 }}>
            <div className="card-header">
              <h2 className="card-title">Preferenze promemoria email</h2>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setShowPrefs(false)}
              >
                Chiudi
              </button>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 14,
                cursor: 'pointer',
                marginBottom: profile.is_admin ? 8 : 0,
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(profile.email_reminders_enabled)}
                disabled={prefBusy}
                onChange={(e) => handleTogglePreference('email_reminders_enabled', e.target.checked)}
              />
              Avvisami via email 24 ore prima della chiusura formazioni
            </label>
            <p style={{ margin: '6px 0 8px 24px', fontSize: 12, color: '#6b7280' }}>
              Nota: i promemoria potrebbero finire nella cartella <strong>Spam / Posta indesiderata</strong> (specie su Gmail). Se non li vedi in arrivo, controlla lì e contrassegnali come &quot;Non spam&quot;.
            </p>

            {profile.is_admin && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(profile.admin_reminders_enabled)}
                  disabled={prefBusy}
                  onChange={(e) => handleTogglePreference('admin_reminders_enabled', e.target.checked)}
                />
                Avvisi admin (chiusure imminenti / controllo risultati)
              </label>
            )}
          </section>
        )}

        {/* Championships tabs */}
        <section className="card card-champ" style={{ marginBottom: 16 }}>
          <div className="champ-tabs">
            {championships.map((champ) => {
              const active = champ.id === selectedChampId
              return (
                <button
                  key={champ.id}
                  type="button"
                  className={`champ-tab ${active ? 'is-active' : ''}`}
                  onClick={() => setSelectedChampId(champ.id)}
                >
                  {champLabel(champ)}
                </button>
              )
            })}
          </div>

          {selectedChamp && (
            <div className="champ-meta">
              <strong>{selectedChamp.name}</strong>
              {selectedChamp.season ? ` · Stagione ${selectedChamp.season}` : ''}
            </div>
          )}
        </section>

        {/* Auth box if not logged in */}
        {authReady && !isLoggedIn && (
          <section className="card" style={{ marginBottom: 16 }}>
            <div className="card-header">
              <h2 className="card-title">
                {authMode === 'login' ? 'Accedi per inviare la formazione' : 'Crea un account'}
              </h2>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${authMode === 'login' ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setAuthMode('login')}
                >
                  Accedi
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${authMode === 'signup' ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setAuthMode('signup')}
                >
                  Registrati
                </button>
              </div>
            </div>

            <form onSubmit={handleAuthSubmit} className="auth-form">
              {authMode === 'signup' && (
                <label className="field">
                  <span>Alias / Nickname</span>
                  <input
                    type="text"
                    value={alias}
                    onChange={(e) => setAlias(e.target.value)}
                    placeholder="Es. Pilota99"
                    required
                  />
                </label>
              )}

              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@esempio.it"
                  required
                />
              </label>

              <label className="field">
                <span>Password</span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                  required
                />
              </label>

              {authMode === 'signup' && (
                <>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={signupReminders}
                      onChange={(e) => setSignupReminders(e.target.checked)}
                    />
                    Avvisami via email 24 ore prima della chiusura formazioni
                  </label>
                  <p style={{ margin: '-4px 0 0 24px', fontSize: 12, color: '#6b7280' }}>
                    Le email (sia di conferma che i promemoria) potrebbero finire in <strong>Spam / Posta indesiderata</strong>.
                  </p>
                </>
              )}

              <button type="submit" className="btn btn-primary" disabled={authBusy}>
                {authBusy
                  ? 'Attendere...'
                  : authMode === 'login'
                    ? 'Accedi'
                    : 'Registrati'}
              </button>
            </form>
          </section>
        )}

        {/* Calendar / Rallies */}
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-header">
            <h2 className="card-title">Calendario rally</h2>
            {profile?.alias && <span className="muted">Giocatore: {profile.alias}</span>}
          </div>

          {loadingInit || loadingRallies ? (
            <p className="muted">Caricamento calendario...</p>
          ) : rallies.length === 0 ? (
            <p className="muted">Nessun rally disponibile per questo campionato.</p>
          ) : (
            <div className="rally-list">
              {rallies.map((rally) => {
                const phase = getRallyPhase(rally)
                const isSelected = rally.id === selectedRallyId
                const ewrcUrl = buildEwrcLink(rally, phase)

                const badgeText =
                  phase === 'completed'
                    ? 'Concluso'
                    : phase === 'live'
                      ? 'In corso'
                      : 'In programma'

                const actionText =
                  phase === 'completed'
                    ? 'Risultati eWRC'
                    : phase === 'live'
                      ? 'Tempi PS'
                      : 'Scheda eWRC'

                return (
                  <div
                    key={rally.id}
                    className={`rally-row ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setSelectedRallyId(rally.id)}
                  >
                    <div className="rally-main">
                      <div className="rally-top">
                        {ewrcUrl ? (
                          <a
                            href={ewrcUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rally-link"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {rally.name}
                          </a>
                        ) : (
                          <span className="rally-link">{rally.name}</span>
                        )}
                        <span className={`badge badge-${phase}`}>{badgeText}</span>
                      </div>
                      <div className="rally-sub">
                        Chiusura formazioni: {formatDateTime(rally.lock_at)}
                      </div>
                    </div>

                    <div className="rally-actions">
                      {ewrcUrl && (
                        <a
                          href={ewrcUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm btn-ghost"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {actionText}
                        </a>
                      )}
                      <button
                        type="button"
                        className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-outline'}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedRallyId(rally.id)
                        }}
                      >
                        {isSelected ? 'Selezionato' : 'Seleziona'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <AdSlot slotId="mid-banner" style={{ marginBottom: 16 }} />

        {/* Lineup Form */}
        {selectedRally && (
          <section className="card" style={{ marginBottom: 16 }}>
            <LineupForm
              rally={selectedRally}
              championship={selectedChamp}
              userId={userId}
              phase={getRallyPhase(selectedRally)}
              onSaved={() => {
                setInfoMsg('Formazione salvata.')
                setLeaderboardRefreshKey((k) => k + 1)
              }}
            />
          </section>
        )}

        {/* Leaderboard */}
        {selectedChamp && (
          <section className="card" style={{ marginBottom: 16 }}>
            <Leaderboard
              championshipId={selectedChamp.id}
              rallyId={selectedRally?.id || null}
              refreshKey={leaderboardRefreshKey}
            />
          </section>
        )}

        <AdSlot slotId="bottom-banner" />
      </main>

      {showRules && (
        <div
          className="modal-backdrop"
          onClick={() => setShowRules(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 50,
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 520, width: '100%' }}
          >
            <div className="card-header">
              <h2 className="card-title">Regolamento</h2>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setShowRules(false)}
              >
                Chiudi
              </button>
            </div>
            <p style={{ fontSize: 14, color: '#374151', margin: 0 }}>
              Inserisci la tua formazione prima della chiusura indicata per ciascun rally.
              Una volta chiusa la gara, i link puntano automaticamente ai tempi PS in corso e ai risultati finali su eWRC-results.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
