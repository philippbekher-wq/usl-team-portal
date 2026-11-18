// Confirmation emails, sent directly through the Resend API. Styling follows
// supabase/templates/sign-in-code.html; email clients ignore CSS variables, so
// the design tokens are inlined as hex. Everything a user typed is escaped.

import { formatDeadline, mediaTypeLabel, TRACK_LABELS, type Track } from './rules.ts'

export type SubmissionSummary = {
  id: string
  submissionCode: string
  seasonYear: number
  receivedAt: string
  replyBy: string | null
  track: Track
  version: number
  flags: string[]
  mediaType: string
  submittedByEmail: string
  confirmationEmailSentAt: string | null
  orgCode: string
  orgName: string
  materialTypeLabel: string
  sponsors: string[]
  players: string[]
  files: { id: string; storagePath: string; fileName: string; isUnsupported: boolean }[]
}

export type BatchSummary = {
  id: string
  seasonYear: number
  submittedAt: string
  folderUrl: string
  indexFilePath: string
  indexFileName: string
  submittedByEmail: string
  confirmationEmailSentAt: string | null
  orgCode: string
  orgName: string
}

const SEND_ATTEMPTS = 3
const RETRY_DELAY_MS = 700
export type EmailMessage = { subject: string; html: string; text: string }

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const FONT = "Inter,'Segoe UI',Helvetica,Arial,sans-serif"

function row(label: string, value: string) {
  return `<tr>
    <td style="padding:10px 0;border-top:1px solid #dde3ec;font-size:13px;line-height:1.5;color:#62708a;width:120px;vertical-align:top;">${escapeHtml(label)}</td>
    <td style="padding:10px 0;border-top:1px solid #dde3ec;font-size:14px;line-height:1.5;color:#0f1e33;vertical-align:top;">${escapeHtml(value)}</td>
  </tr>`
}

function layout(input: { title: string; preview: string; heading: string; intro: string; highlight: string; body: string; portalUrl: string; portalName?: string; linkLabel?: string }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${escapeHtml(input.title)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f6fa;-webkit-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f4f6fa;">${escapeHtml(input.preview)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6fa;">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border:1px solid #dde3ec;border-radius:16px;overflow:hidden;font-family:${FONT};color:#0f1e33;">
            <tr>
              <td style="background-color:#0b1f3a;background-image:linear-gradient(135deg,#0b1f3a 0%,#214e8c 100%);padding:28px 32px 26px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr><td style="width:28px;height:4px;background-color:#17aa8e;border-radius:2px;font-size:0;line-height:0;">&nbsp;</td></tr>
                </table>
                <p style="margin:14px 0 0;font-size:13px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#ffffff;">${escapeHtml(input.portalName ?? 'USL Team Portal')}</p>
                <p style="margin:4px 0 0;font-size:13px;color:#b9c6da;">Image Rights Approvals</p>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 32px 8px;">
                <h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;font-weight:700;letter-spacing:-0.3px;color:#0f1e33;">${escapeHtml(input.heading)}</h1>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#62708a;">${escapeHtml(input.intro)}</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td align="center" style="background-color:#ebf0f6;border:1px solid #dde3ec;border-radius:12px;padding:20px 12px;">
                      ${input.highlight}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px 8px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${input.body}</table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px 32px;font-size:14px;line-height:1.6;">
                <a href="${escapeHtml(input.portalUrl)}" style="color:#214e8c;font-weight:600;">${escapeHtml(input.linkLabel ?? 'View Image Rights Approvals in the Team Portal')}</a>
              </td>
            </tr>
            <tr>
              <td style="background-color:#fdecec;padding:14px 32px;font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#d22b2b;">
                Confidential &middot; For authorized personnel only
              </td>
            </tr>
          </table>
          <p style="margin:20px 0 0;font-family:${FONT};font-size:12px;color:#8a96ab;">
            Sent by ${escapeHtml(input.portalName ?? 'USL Team Portal')} &middot; Please don&rsquo;t reply to this email.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

export function submissionEmail(summary: SubmissionSummary, portalUrl: string) {
  const deadline = summary.replyBy ? formatDeadline(summary.replyBy) : null
  const code = escapeHtml(summary.submissionCode)
  const highlight = `<span style="font-family:'SF Mono',Menlo,Consolas,'Courier New',monospace;font-size:24px;line-height:1;font-weight:700;letter-spacing:1px;color:#0b1f3a;">${code}</span>
    <p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:#62708a;">${
      deadline
        ? `USLPA reply by <strong style="color:#0f1e33;">${escapeHtml(deadline)}</strong>`
        : 'No per-item deadline on the Streamlined track'
    }</p>`

  const rows = [
    row('Organization', summary.orgName),
    row('Media type', mediaTypeLabel(summary.mediaType)),
    row('Material type', summary.materialTypeLabel),
    row('Sponsors', summary.sponsors.join(', ')),
    row('Players', summary.players.join(', ')),
    row('Track', TRACK_LABELS[summary.track]),
    ...(summary.version > 1 ? [row('Version', String(summary.version))] : []),
    row('Received', formatDeadline(summary.receivedAt)),
  ].join('')

  const subject = `Submission received: ${summary.submissionCode}`
  const html = layout({
    title: subject,
    preview: deadline
      ? `${summary.submissionCode} was received. USLPA reply by ${deadline}.`
      : `${summary.submissionCode} was received.`,
    heading: 'Submission received',
    intro: 'The USLPA has your submission. Keep this ID for your records.',
    highlight,
    body: rows,
    portalUrl,
  })
  const text = [
    `Submission received: ${summary.submissionCode}`,
    deadline ? `USLPA reply by: ${deadline}` : 'No per-item deadline on the Streamlined track',
    '',
    `Organization: ${summary.orgName}`,
    `Media type: ${mediaTypeLabel(summary.mediaType)}`,
    `Material type: ${summary.materialTypeLabel}`,
    `Sponsors: ${summary.sponsors.join(', ')}`,
    `Players: ${summary.players.join(', ')}`,
    `Track: ${TRACK_LABELS[summary.track]}`,
    `Received: ${formatDeadline(summary.receivedAt)}`,
    '',
    `Team Portal: ${portalUrl}`,
  ].join('\n')
  return { subject, html, text }
}

export function batchEmail(summary: BatchSummary, portalUrl: string) {
  const subject = `Year-end batch received: ${summary.orgName} ${summary.seasonYear}`
  const highlight = `<span style="font-size:18px;line-height:1.3;font-weight:700;color:#0b1f3a;">${escapeHtml(summary.orgName)} &middot; ${summary.seasonYear}</span>
    <p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:#62708a;">Received ${escapeHtml(formatDeadline(summary.submittedAt))}</p>`
  const html = layout({
    title: subject,
    preview: `Your ${summary.seasonYear} year-end batch was received.`,
    heading: 'Year-end batch received',
    intro: 'The USLPA has your year-end batch and will import the items from your index sheet.',
    highlight,
    body: [row('Folder', summary.folderUrl), row('Index sheet', summary.indexFileName)].join(''),
    portalUrl,
  })
  const text = [
    subject,
    '',
    `Folder: ${summary.folderUrl}`,
    `Index sheet: ${summary.indexFileName}`,
    `Received: ${formatDeadline(summary.submittedAt)}`,
    '',
    `Team Portal: ${portalUrl}`,
  ].join('\n')
  return { subject, html, text }
}

/** Staff notifications have a review link, separate from the team's receipt. */
export function staffSubmissionEmail(summary: SubmissionSummary, reviewPortalUrl: string): EmailMessage {
  const portalUrl = `${reviewPortalUrl.replace(/\/+$/, '')}/submissions/${encodeURIComponent(summary.id)}`
  const subject = `${summary.version > 1 ? 'Revised submission' : 'New submission'}: ${summary.submissionCode}`
  const deadline = summary.replyBy ? formatDeadline(summary.replyBy) : 'No per-item deadline'
  const details = [
    ['Organization', summary.orgName],
    ['Submitted by', summary.submittedByEmail],
    ['Media type', mediaTypeLabel(summary.mediaType)],
    ['Material type', summary.materialTypeLabel],
    ['Sponsors', summary.sponsors.join(', ')],
    ['Players', summary.players.join(', ')],
    ['Track', TRACK_LABELS[summary.track]],
    ['Version', String(summary.version)],
    ['Received', formatDeadline(summary.receivedAt)],
    ['Reply by', deadline],
  ]
  const html = layout({
    title: subject,
    preview: `${summary.orgName} submitted ${summary.submissionCode}.`,
    heading: summary.version > 1 ? 'Revised submission received' : 'New submission received',
    intro: 'A team has submitted materials. Open the submission in the USLPA review portal to view the details and files.',
    highlight: `<strong>${escapeHtml(summary.submissionCode)}</strong>`,
    body: details.map(([label, value]) => row(label, value)).join(''),
    portalUrl,
    portalName: 'USLPA Review Portal',
    linkLabel: 'Review submission',
  })
  return {
    subject,
    html,
    text: [subject, '', ...details.map(([label, value]) => `${label}: ${value}`), '', `Review submission: ${portalUrl}`].join('\n'),
  }
}

export function staffBatchEmail(summary: BatchSummary, reviewPortalUrl: string): EmailMessage {
  const portalUrl = `${reviewPortalUrl.replace(/\/+$/, '')}/batches`
  const subject = `New year-end batch: ${summary.orgName} ${summary.seasonYear}`
  const details = [
    ['Organization', summary.orgName],
    ['Submitted by', summary.submittedByEmail],
    ['Season', String(summary.seasonYear)],
    ['Folder', summary.folderUrl],
    ['Index sheet', summary.indexFileName],
    ['Received', formatDeadline(summary.submittedAt)],
  ]
  return {
    subject,
    html: layout({
      title: subject,
      preview: `${summary.orgName} submitted a year-end batch.`,
      heading: 'New year-end batch received',
      intro: 'A team has submitted a year-end folder and index sheet. Open Year-end batches in the USLPA review portal to review and import it.',
      highlight: `<strong>${escapeHtml(summary.orgName)} &middot; ${summary.seasonYear}</strong>`,
      body: details.map(([label, value]) => row(label, value)).join(''),
      portalUrl,
      portalName: 'USLPA Review Portal',
      linkLabel: 'View year-end batches',
    }),
    text: [subject, '', ...details.map(([label, value]) => `${label}: ${value}`), '', `USLPA year-end batches: ${portalUrl}`].join('\n'),
  }
}

/** True if Resend accepted the message. Never throws: an email problem must not fail a submission. */
export async function sendEmail(to: string | string[], message: EmailMessage, idempotencyKey?: string) {
  // Keep bulk test runs silent. This affects approvals mail only, not Auth SMTP.
  if (Deno.env.get('APPROVALS_EMAIL_DISABLED') === 'true') return false

  const apiKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('APPROVALS_EMAIL_FROM')
  if (!apiKey || !from) {
    console.log('approvals email not configured; not sending', message.subject)
    return false
  }
  // A test redirect replaces all recipients for both kinds of message.
  const redirectTo = Deno.env.get('APPROVALS_EMAIL_REDIRECT_TO')?.trim()
  const recipients = [...new Set((redirectTo ? [redirectTo] : typeof to === 'string' ? [to] : to)
    .map((email) => email.trim().toLowerCase()).filter(Boolean))]
  if (!recipients.length) return false
  // Resend rate-limits per second, so a brief retry rides out a busy moment.
  for (let attempt = 1; attempt <= SEND_ATTEMPTS; attempt++) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: JSON.stringify({ from, ...message, to: recipients }),
      })
      if (res.ok) return true
      const detail = await res.text()
      if (res.status !== 429 || attempt === SEND_ATTEMPTS) {
        console.error('resend rejected the email', res.status, detail)
        return false
      }
    } catch (error) {
      console.error('resend request failed', error)
      if (attempt === SEND_ATTEMPTS) return false
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * RETRY_DELAY_MS))
  }
  return false
}
