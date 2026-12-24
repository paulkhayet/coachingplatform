export const TEAM_SIZES = ['2–10', '11–25', '26–50', '51–100', 'More than 100'] as const

/** Whether the contact form is about a plan for a team, which asks for a little more. */
export const isTeamPlan = (plan: string) => plan === 'corporate' || plan === 'team'
