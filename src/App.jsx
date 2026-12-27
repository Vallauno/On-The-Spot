import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'
import LineupForm from './LineupForm'
import AdminPanel from './AdminPanel'
import Leaderboard from './Leaderboard'
import RulesPanel from './RulesPanel'
import NewsSection from './NewsSection'

const ENABLE_ADS = false

const CHAMP_COLORS = {
  wrc: '#ea580c',  // Arancione WRC
  erc: '#0284c7',  // Azzurro ERC
  ciar: '#e11d48', // Rosso CIAR
}

function getChampKey(champ) {
  const id = String(champ?.id || '').toLowerCase()
  const name = String(champ?.name || '').toLowerCase()
  if (id.includes('wrc') || name.includes('wrc')) return 'wrc'
  if (id.includes('erc') || name.includes('erc')) return 'erc'
  if (id.includes('ciar') || name.includes('ciar')) return 'ciar'
  return 'ciar'
}

function getRallyPhase(rally) {
  if (rally?.status === 'completed') return 'completed'
  if (rally?.status === 'live' || rally?.status === 'in_progress') return 'live'

  const now = Date.now()
  if (rally?.lock_at) {
    const lockTs = new Date(rally.lock_at).getTime()
    if (!Number.isNaN(lockTs) && now >= lockTs) {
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

function buildGoogleNewsLink(champName, rallyTitle) {
  const q = rallyTitle ? `${rallyTitle} ${champName || 'rally'} rally` : `${champName || 'rally'} news`
  return `https://news.google.com/search?q=${encodeURIComponent(q)}&hl=it&gl=IT&ceid=IT:it`
}

function formatRallyDate(dateStr) {
  if (!dateStr) return 'Data da definire'
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString('it-IT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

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

  // Auth states: 'login' | 'signup' | 'forgot' | 'reset'
  const [authMode, setAuthMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [alias, setAlias] = useState('')
  const [signupReminders, setSignupReminders] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [authNotice, setAuthNotice] = useState(null)

  const [editingAlias, setEditingAlias] = useState(false)
  const [newAlias, setNewAlias] = useState('')
  const [aliasBusy, setAliasBusy] = useState(false)

  const [showPrefs, setShowPrefs] = useState(false)
  const [prefBusy, setPrefBusy] = useState(false)
  const [showRules, setShowRules] = useState(false)

  const [statusMsg, setStatusMsg] = useState(null)
  const [error, setError] = useState(null)

  const selectedChampionship = useMemo(
    () => championships.find((c) => c.id === selectedChampId) || null,
    [championships, selectedChampId]
  )

  const champKey = getChampKey(selectedChampionship)

  const activeRally = useMemo(() => {
    if (!rallies.length) return null
    return rallies.find((r) => r.status !== 'completed') || rallies[0]
  }, [rallies])

  const completedCount = useMemo(
    () => rallies.filter((r) => getRallyPhase(r) === 'completed').length,
    [rallies]
  )

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session || null)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession || null)

      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('reset')
        setAuthNotice({
          type: 'success',
          text: 'Inserisci la tua nuova password per completare il recupero.',
        })
      }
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
        .select('id, alias, email, is_admin, email_reminders_enabled, admin_reminders_enabled, created_at')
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
            email_reminders_enabled: Boolean(session.user.user_metadata?.email_reminders_enabled),
          })
          .select('id, alias, email, is_admin, email_reminders_enabled, admin_reminders_enabled, created_at')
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
    setAuthNotice(null)
    setAuthBusy(true)

    try {
      if (authMode === 'signup') {
        const cleanAlias = alias.trim()
        if (!cleanAlias) {
          setAuthNotice({ type: 'error', text: 'Inserisci un alias giocatore.' })
          return
        }

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              alias: cleanAlias,
              email_reminders_enabled: signupReminders,
            },
          },
        })
        if (signUpErr) throw signUpErr

        if (data.user && data.session) {
          await supabase.from('profiles').upsert({
            id: data.user.id,
            alias: cleanAlias,
            email: data.user.email,
            email_reminders_enabled: signupReminders,
          })
          setAuthNotice({ type: 'success', text: 'Registrazione completata!' })
        } else {
          setAuthNotice({
            type: 'success',
            text: 'Registrazione inviata: controlla la tua email (anche Spam) per confermare l’account.',
          })
        }
      } else if (authMode === 'forgot') {
        const cleanEmail = email.trim()
        if (!cleanEmail) {
          setAuthNotice({ type: 'error', text: 'Inserisci la tua email.' })
          return
        }

        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: window.location.origin,
        })
        if (resetErr) throw resetErr

        setAuthNotice({
          type: 'success',
          text: 'Email inviata! Controlla la posta (anche lo spam) e clicca sul link per scegliere la nuova password.',
        })
      } else if (authMode === 'reset') {
        if (newPassword.length < 6) {
          setAuthNotice({ type: 'error', text: 'La password deve avere almeno 6 caratteri.' })
          return
        }

        const { error: updateErr } = await supabase.auth.updateUser({
          password: newPassword,
        })
        if (updateErr) throw updateErr

        setNewPassword('')
        setAuthMode('login')
        setAuthNotice({
          type: 'success',
          text: 'Password aggiornata con successo!',
        })
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (signInErr) throw signInErr
        setAuthNotice(null)
      }
    } catch (err) {
      setAuthNotice({ type: 'error', text: err.message })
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
      .select('id, alias, email, is_admin, email_reminders_enabled, admin_reminders_enabled, created_at')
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

  async function handleTogglePreference(field, value) {
    if (!session?.user) return
    setPrefBusy(true)
    setError(null)
    setStatusMsg(null)

    const { data, error: err } = await supabase
      .from('profiles')
      .update({ [field]: value })
      .eq('id', session.user.id)
      .select('id, alias, email, is_admin, email_reminders_enabled, admin_reminders_enabled, created_at')
      .single()

    setPrefBusy(false)
    if (err) {
      setError(err.message)
    } else {
      setProfile(data)
      setStatusMsg('Preferenze email aggiornate!')
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    setAuthMode('login')
    setShowPrefs(false)
    setAuthNotice({ type: 'success', text: 'Disconnesso.' })
    setStatusMsg(null)
    setError(null)
  }

  const showAuthSection = !session || authMode === 'reset'

  return (
    <div className="app-wrapper" data-champ={champKey}>
      <header className="app-header">
        <div className="app-header-inner">
          <div>
            <h1 className="brand-title">
              On-The-<span>Spot</span>
            </h1>
            <p className="brand-sub">Fantarally • WRC • ERC • CIAR</p>
          </div>

          <div className="header-user">
            <button
              type="button"
              className="btn btn-ghost-light"
              onClick={() => setShowRules(true)}
            >
              Regolamento
            </button>

            {session ? (
              <>
                {!editingAlias ? (
                  <>
                    <span>
                      Ciao, <strong>{profile?.alias || session.user.email}</strong>
                      {profile?.is_admin ? ' (Admin)' : ''}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost-light"
                      onClick={() => {
                        setNewAlias(profile?.alias || '')
                        setEditingAlias(true)
                      }}
                    >
                      Alias
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-light"
                      onClick={() => setShowPrefs((prev) => !prev)}
                    >
                      Email
                    </button>
                  </>
                ) : (
                  <form onSubmit={handleSaveAlias} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="text"
                      className="input"
                      value={newAlias}
                      onChange={(e) => setNewAlias(e.target.value)}
                      placeholder="Nuovo alias"
                      required
                      style={{ width: 140, padding: '6px 8px' }}
                    />
                    <button type="submit" disabled={aliasBusy} className="btn btn-accent btn-sm">
                      {aliasBusy ? '...' : 'Salva'}
                    </button>
                    <button type="button" onClick={() => setEditingAlias(false)} className="btn btn-ghost-light">
                      Annulla
                    </button>
                  </form>
                )}
                <button onClick={handleLogout} className="btn btn-ghost-light">
                  Esci
                </button>
              </>
            ) : (
              <span className="header-status-guest">Non connesso</span>
            )}
          </div>
        </div>
      </header>

      <main className="app-shell">
        {session && showPrefs && profile && (
          <section className="card" style={{ marginTop: 0, background: '#f9fafb' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 14 }}>Preferenze promemoria email</strong>
              <button type="button" onClick={() => setShowPrefs(false)} className="btn btn-outline btn-sm">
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
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(profile.admin_reminders_enabled)}
                  disabled={prefBusy}
                  onChange={(e) => handleTogglePreference('admin_reminders_enabled', e.target.checked)}
                />
                (Admin) Avvisami via email quando un rally è pronto per i risultati
              </label>
            )}
          </section>
        )}

        <AdSlot label="Banner superiore (disattivato in test)" />

        {error && <div className="alert alert-error">Errore: {error}</div>}
        {statusMsg && <div className="alert alert-success">{statusMsg}</div>}

        {showAuthSection && (
          <section className="card auth-card">
            {authMode !== 'reset' && (
              <div className="auth-tabs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login')
                    setAuthNotice(null)
                  }}
                  className={`btn ${authMode === 'login' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ flex: 1 }}
                >
                  Accedi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup')
                    setAuthNotice(null)
                  }}
                  className={`btn ${authMode === 'signup' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ flex: 1 }}
                >
                  Registrati
                </button>
              </div>
            )}

            {authMode === 'forgot' && (
              <p className="card-subtitle">
                Inserisci la tua email: ti invieremo un link per impostare una nuova password.
              </p>
            )}

            {authMode === 'reset' && (
              <h3 className="card-title" style={{ marginBottom: 12 }}>
                Imposta nuova password
              </h3>
            )}

            {authNotice && (
              <div
                className={`alert ${authNotice.type === 'error' ? 'alert-error' : 'alert-success'}`}
                style={{ marginTop: 0, marginBottom: 12 }}
              >
                {authNotice.text}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} style={{ display: 'grid', gap: 10 }}>
              {authMode === 'signup' && (
                <input
                  type="text"
                  className="input"
                  placeholder="Alias giocatore"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                  required
                />
              )}

              {authMode !== 'reset' && (
                <input
                  type="email"
                  className="input"
                  placeholder="Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              )}

              {(authMode === 'login' || authMode === 'signup') && (
                <input
                  type="password"
                  className="input"
                  placeholder="Password (min. 6 caratteri)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                />
              )}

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

              {authMode === 'reset' && (
                <input
                  type="password"
                  className="input"
                  placeholder="Nuova password (min. 6 caratteri)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                />
              )}

              <button type="submit" disabled={authBusy} className="btn btn-accent">
                {authBusy
                  ? 'Attendere...'
                  : authMode === 'signup'
                    ? 'Crea account'
                    : authMode === 'forgot'
                      ? 'Invia link di recupero'
                      : authMode === 'reset'
                        ? 'Salva nuova password'
                        : 'Entra'}
              </button>
            </form>

            {authMode === 'login' && (
              <button
                type="button"
                className="auth-link"
                onClick={() => {
                  setAuthMode('forgot')
                  setAuthNotice(null)
                }}
              >
                Password dimenticata?
              </button>
            )}

            {authMode === 'forgot' && (
              <button
                type="button"
                className="auth-link"
                style={{ color: '#4b5563' }}
                onClick={() => {
                  setAuthMode('login')
                  setAuthNotice(null)
                }}
              >
                ← Torna al login
              </button>
            )}
          </section>
        )}

        <nav className="champ-nav">
          {championships.map((c) => {
            const isActive = c.id === selectedChampId
            const key = getChampKey(c)
            return (
              <button
                key={c.id}
                onClick={() => setSelectedChampId(c.id)}
                className={`champ-tab ${isActive ? 'active' : ''}`}
                style={{ '--tab-color': CHAMP_COLORS[key] }}
              >
                {c.name}
              </button>
            )
          })}
        </nav>

        <section className="card card-champ">
          {selectedChampionship ? (
            <>
              <h2 className="card-title">
                {selectedChampionship.name} — Stagione {selectedChampionship.season_year}
              </h2>

              <div className="champ-meta">
                <span className="meta-pill">
                  Scarti fine stagione: {selectedChampionship.drop_worst_count}
                </span>
                <span className="meta-pill">
                  Gare disputate: {completedCount}/{rallies.length}
                </span>
                {activeRally?.lock_at && (
                  <span className="meta-pill">
                    Prossimo lock: {new Date(activeRally.lock_at).toLocaleString('it-IT', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>

              <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Calendario rally</h3>
              {loadingRallies ? (
                <p className="card-subtitle" style={{ marginBottom: 0 }}>
                  Caricamento rally...
                </p>
              ) : rallies.length === 0 ? (
                <p className="card-subtitle" style={{ marginBottom: 0 }}>
                  Nessun rally ancora inserito per questo campionato.
                </p>
              ) : (
                <ul className="rally-list">
                  {rallies.map((r) => {
                    const phase = getRallyPhase(r)
                    const ewrcUrl = buildEwrcLink(r, phase)
                    const title = r.name || r.title || `Rally #${r.id}`
                    const newsUrl = buildGoogleNewsLink(selectedChampionship.name, title)
                    const badgeLabel =
                      phase === 'completed'
                        ? 'Concluso'
                        : phase === 'live'
                          ? 'In corso'
                          : 'In programma'
                    const badgeClass =
                      phase === 'completed'
                        ? 'badge-done'
                        : phase === 'live'
                          ? 'badge-live'
                          : 'badge-upcoming'
                    const actionLabel =
                      phase === 'completed'
                        ? 'Risultati ↗'
                        : phase === 'live'
                          ? 'Prove speciali ↗'
                          : 'Dettagli ↗'

                    return (
                      <li key={r.id} className={`rally-item is-${phase}`}>
                        <div className="rally-info">
                          {ewrcUrl ? (
                            <a
                              href={ewrcUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rally-link"
                            >
                              {title}
                            </a>
                          ) : (
                            <span className="rally-link">{title}</span>
                          )}
                          <span className="rally-date">{formatRallyDate(r.rally_date)}</span>
                        </div>

                        <div className="rally-meta-right">
                          <a
                            href={newsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rally-ext-hint"
                          >
                            News ↗
                          </a>
                          {ewrcUrl && (
                            <a
                              href={ewrcUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rally-ext-hint"
                            >
                              {actionLabel}
                            </a>
                          )}
                          <span className={`badge ${badgeClass}`}>{badgeLabel}</span>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          ) : (
            <p className="card-subtitle" style={{ marginBottom: 0 }}>
              Caricamento campionati...
            </p>
          )}
        </section>

        {session && activeRally && (
          <LineupForm rally={activeRally} user={session.user} />
        )}

        <NewsSection championship={selectedChampionship} rally={activeRally} />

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
      </main>

      {showRules && (
        <RulesPanel
          onClose={() => setShowRules(false)}
          championships={championships}
          isLoggedIn={Boolean(session)}
        />
      )}
    </div>
  )
}
