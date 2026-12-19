// Optional: "posts are waiting for your OK" emails, sent with Resend (https://resend.com).
//   RESEND_API_KEY  without it, no email is sent
//   EMAIL_FROM      the sender, e.g. "Alkhat Instagram bot <bot@your-domain.com>" (a domain verified in Resend)
const RESEND_URL = 'https://api.resend.com/emails'

export async function sendEmail({ to, subject, html, text, key }) {
  const apiKey = process.env.RESEND_API_KEY || ''
  const from = process.env.EMAIL_FROM || ''
  if (!apiKey || !from || !to) return false
  try {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}) },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
      signal: AbortSignal.timeout(6000),
    })
    if (!res.ok) console.error('Resend refused an email', res.status, (await res.text()).slice(0, 300))
    return res.ok
  } catch (err) {
    console.error('Sending an email failed', err)
    return false
  }
}
