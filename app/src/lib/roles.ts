import type { MemberRole } from '@/db/schema'

/** `coach` is anyone who takes bookings. The name in the database is from before the pivot (D-085). */
export const roleLabel: Record<MemberRole, string> = { owner: 'Owner', admin: 'Administrator', coach: 'Member' }

/** Mirrors the database policies; the database remains the source of truth. */
export const canManageTeam = (role: MemberRole) => role === 'owner'
export const canSeePricing = (role: MemberRole) => role === 'owner' || role === 'admin'
/** Who can change a booking: its host, or an owner/administrator of the business. */
export const canManageBookings = (m: { id: string; role: MemberRole }, hostMembershipId: string) => m.role === 'owner' || m.role === 'admin' || m.id === hostMembershipId
/** The same, across every business someone works in: its host, or an owner/administrator of its business. */
export const canChangeBooking = (user: { id: string }, workspaces: { businessId: string; role: MemberRole }[], b: { businessId: string; hostUserId: string }) =>
  workspaces.some((w) => w.businessId === b.businessId && (w.role === 'owner' || w.role === 'admin' || b.hostUserId === user.id))
/** Owners and administrators can see the business's payment setup (stripe_accounts RLS). */
export const canSeePayments = (role: MemberRole) => role === 'owner' || role === 'admin'
/** Connecting or changing the Stripe account is a financial action: owners, or administrators with financial delegation (P-02). */
export const canManagePayments = (m: { role: MemberRole; financial: boolean }) => m.role === 'owner' || (m.role === 'admin' && m.financial)
/** Saving prices and payment terms requires financial delegation. */
export const canManageCoachingPackages = canManagePayments
/** Operational client and guardian records are managed by owners and administrators. */
export const canManageClients = (role: MemberRole) => role === 'owner' || role === 'admin'
/** Owners and administrators choose who hosts a booking page, including shared pages (D-061; mirrors can_manage_booking_page). */
export const canAssignHosts = (role: MemberRole) => role === 'owner' || role === 'admin'
/** The team dashboard (D-074): intake, assignments and the attention queue are for owners and administrators. */
export const canUseDashboard = (role: MemberRole) => role === 'owner' || role === 'admin'
/** Revenue, profit and coach pay are the owner's alone. */
export const canSeeFinances = (role: MemberRole) => role === 'owner'
