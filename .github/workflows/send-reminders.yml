const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/+$/, '')
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY
const RESEND_API_KEY = process.env.RESEND_API_KEY
const SITE_URL = process.env.SITE_URL || 'https://on-the-spot.workers.dev'
const FROM_EMAIL = process.env.FROM_EMAIL || 'On-The-Spot <onboarding@resend.dev>'

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !RESEND_API_KEY) {
  console.error('Mancano SUPABASE_URL, SUPABASE_SECRET_KEY o RESEND_API_KEY.')
  process.exit(1)
}

const sbHeaders = {
  apikey: SUPABASE_SECRET_KEY,
  'Content-Type': 'application/json',
}

async function sbGet(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: sbHeaders })
  if (!res.ok) {
    throw new Error(`Supabase GET ${path} fallito (${res.status}): ${await res.text()}`)
  }
  return res.json()
}

async function sbInsertLog(rallyId, userId, emailType) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/email_logs`, {
    method: 'POST',
    headers: { ...sbHeaders, Prefer: 'return=minimal' },
    body: JSON.stringify({
      rally_id: rallyId,
      user_id: userId,
      email_type: emailType,
    }),
  })
  if (res.status === 409) return false // già inviata
  if (!res.ok) {
    throw new Error(`Supabase INSERT email_logs fallito (${res.status}): ${await res.text()}`)
  }
  return true
}

async function sendEmail(to, subject, html) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to: [to],
      subject,
      html,
    }),
  })
  if (!res.ok) {
    console.error(`Invio Resend fallito verso ${to} (${res.status}): ${await res.text()}`)
    return false
  }
  return true
}

async function main() {
  const now = new Date()
  const nowIso = now.toISOString()
  const in24hIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()

  console.log(`Controllo promemoria alle ${nowIso}`)

  // 1. Rally con chiusura formazioni entro le prossime 24h
  const upcomingRallies = await sbGet(
    `rallies?select=id,name,championship_id,lock_at,status&status=neq.completed&lock_at=gt.${encodeURIComponent(nowIso)}&lock_at=lte.${encodeURIComponent(in24hIso)}`
  )

  if (upcomingRallies.length > 0) {
    const users = await sbGet(
      `profiles?select=id,alias,email&email_reminders_enabled=eq.true&email=not.is.null`
    )

    for (const rally of upcomingRallies) {
      const lockLabel = new Date(rally.lock_at).toLocaleString('it-IT', {
        timeZone: 'Europe/Rome',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
      const champLabel = String(rally.championship_id || '').toUpperCase()

      for (const user of users) {
        const existing = await sbGet(
          `email_logs?select=id&rally_id=eq.${rally.id}&user_id=eq.${user.id}&email_type=eq.user_24h_reminder`
        )
        if (existing.length > 0) continue

        const subject = `⏰ [${champLabel}] ${rally.name}: formazioni in chiusura!`
        const html = `
          <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#111827;">
            <h2 style="margin-bottom:8px;">Ciao ${user.alias || 'pilota'}!</h2>
            <p>Mancano meno di 24 ore allo shakedown del <strong>${rally.name}</strong> (${champLabel}).</p>
            <p>Chiusura formazioni: <strong>${lockLabel}</strong>.</p>
            <p style="margin:20px 0;">
              <a href="${SITE_URL}" style="background:#e11d48;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:700;">
                Controlla la formazione
              </a>
            </p>
            <p style="font-size:12px;color:#6b7280;">
              Ricevi questa email perché hai attivato i promemoria su On-The-Spot. Puoi disattivarli in qualsiasi momento dal pulsante "Email" in alto sul sito.
            </p>
          </div>
        `

        const ok = await sendEmail(user.email, subject, html)
        if (ok) {
          await sbInsertLog(rally.id, user.id, 'user_24h_reminder')
          console.log(`Promemoria inviato a ${user.email} per ${rally.name}`)
        }
      }
    }
  } else {
    console.log('Nessun rally in chiusura nelle prossime 24 ore.')
  }

  // 2. Alert Admin: rally passati da almeno 72h dal lock e non ancora completati
  const cutoff72hIso = new Date(now.getTime() - 72 * 60 * 60 * 1000).toISOString()
  const readyRallies = await sbGet(
    `rallies?select=id,name,championship_id,lock_at,status&status=neq.completed&lock_at=lte.${encodeURIComponent(cutoff72hIso)}`
  )

  if (readyRallies.length > 0) {
    const admins = await sbGet(
      `profiles?select=id,alias,email&is_admin=eq.true&admin_reminders_enabled=eq.true&email=not.is.null`
    )

    for (const rally of readyRallies) {
      const champLabel = String(rally.championship_id || '').toUpperCase()

      for (const admin of admins) {
        const existing = await sbGet(
          `email_logs?select=id&rally_id=eq.${rally.id}&user_id=eq.${admin.id}&email_type=eq.admin_results_ready`
        )
        if (existing.length > 0) continue

        const subject = `🏁 [Admin ${champLabel}] ${rally.name}: pronto per i risultati`
        const html = `
          <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#111827;">
            <h2 style="margin-bottom:8px;">Ciao ${admin.alias || 'Admin'},</h2>
            <p>Il <strong>${rally.name}</strong> (${champLabel}) dovrebbe essere concluso ed è pronto per l'importazione dei risultati e il calcolo dei punteggi.</p>
            <p style="margin:20px 0;">
              <a href="${SITE_URL}" style="background:#111827;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:700;">
                Apri il pannello Admin
              </a>
            </p>
          </div>
        `

        const ok = await sendEmail(admin.email, subject, html)
        if (ok) {
          await sbInsertLog(rally.id, admin.id, 'admin_results_ready')
          console.log(`Alert admin inviato a ${admin.email} per ${rally.name}`)
        }
      }
    }
  } else {
    console.log('Nessun rally in attesa di risultati admin.')
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
