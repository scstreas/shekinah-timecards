export const INVITATION_SENDER = 'noreply@shekinahchristian.org'
export const INVITATION_SUBJECT = 'Your Shekinah Timecards invitation'
export const INVITATION_SUBJECT_LIMIT = 160
export const INVITATION_MESSAGE_LIMIT = 6000
export const INVITATION_EXPIRY_DAYS = 7
export const INVITATION_HASH_KEY = 'employee_invite'

export function defaultInvitationMessage(employee) {
  return [
    `Hi ${employee.fullName?.trim() || 'there'},`,
    'You’re invited to Shekinah Timecards. Use the secure link at the end of this email to choose a password. After setup, sign in with the email address that received this invitation.',
    ...(employee.nonExempt ? [
      '1. Open My time and choose the week you’re working on. Each timecard covers Sunday through Saturday.',
      '2. Clock in and out as you work, or enter your In and Out times manually and save them. On your phone, use Today to clock in and out and My week to review or edit your times.',
      '3. Review your hours and submit the week when it’s complete. If you need to make a correction before approval, withdraw the week, edit it, and submit it again.',
    ] : []),
    'If you need help signing in or have a timecard question, contact the school office. Please don’t reply to this email.',
  ].join('\n\n')
}
