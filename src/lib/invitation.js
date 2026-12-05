export const INVITATION_SENDER = 'noreply@shekinahchristian.org'
export const INVITATION_SUBJECT_LIMIT = 160
export const INVITATION_MESSAGE_LIMIT = 6000
export const INVITATION_EXPIRY_DAYS = 7
export const INVITATION_HASH_KEY = 'employee_invite'
export const EMPLOYEE_NAME_LIMIT = 120

export const DEFAULT_INVITATION_TEMPLATE = {
  subject: 'Your Shekinah Timecards invitation',
  message: [
    'Hi {{name}},',
    'You’re invited to Shekinah Timecards. Use the secure link at the end of this email to choose a password. After setup, sign in with the email address that received this invitation.',
    '{{timecard_instructions}}',
    'If you need help signing in or have a timecard question, contact the school office. Please don’t reply to this email.',
  ].join('\n\n'),
  timecardInstructions: [
    '1. Open My time and choose the week you’re working on. Each timecard covers Sunday through Saturday.',
    '2. Clock in and out as you work, or enter your In and Out times manually and save them. On your phone, use Today to clock in and out and My week to review or edit your times.',
    '3. Review your hours and submit the week when it’s complete. If you need to make a correction before approval, withdraw the week, edit it, and submit it again.',
  ].join('\n\n'),
}

export function fillInvitationTemplate(template, employee) {
  const name = employee.fullName?.trim().replace(/\s+/g, ' ').slice(0, EMPLOYEE_NAME_LIMIT) || 'there'
  const insertName = (text) => text.replaceAll('{{name}}', () => name)
  const instructions = employee.nonExempt ? insertName(template.timecardInstructions) : ''
  const message = instructions ? template.message : template.message.replace(/^[ \t]*\{\{timecard_instructions\}\}[ \t]*(?:\r?\n){1,2}/gm, '')
  return {
    subject: insertName(template.subject).trim(),
    message: message.replace(/\{\{(name|timecard_instructions)\}\}/g,
      (_, field) => field === 'name' ? name : instructions).trim(),
  }
}
