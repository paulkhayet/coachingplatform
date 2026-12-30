import { boolean, check, date, foreignKey, index, integer, jsonb, pgEnum, pgTable, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import { authUsers } from 'drizzle-orm/supabase'
import type { AfterLink } from '@/lib/booking/after-booking'
import type { AutoEmail } from '@/lib/booking/auto-emails'
import type { EmailMessage } from '@/lib/booking/emails'
import type { OpenTime } from '@/lib/booking/open-times'

// Every business-owned table carries business_id and is protected by row-level security
// (see drizzle/*_rls.sql). The browser only ever talks to Postgres through those policies.
//
// The coaching features are gone (D-136), but their tables and columns are still in the database, so they stay
// here too: without them, `db:generate` would write a migration that drops them, and production migrates itself.
// They are coaching_packages, coaching_clients, client_*, family_access, coaching_reservation_locations,
// coach_pay_rates, intake_settings, inquiries, inquiry_events, and the columns marked D-136 below.

export const memberRole = pgEnum('member_role', ['owner', 'admin', 'coach'])
export const memberStatus = pgEnum('member_status', ['active', 'invited', 'inactive'])

export const businesses = pgTable(
  'businesses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    timezone: text('timezone').notNull().default('America/New_York'),
    // D-077. `personal`: one person's own scheduling page, made at sign-up (at most one each), named after
    // them. `business`: a named business that can have a team. Set by the server only (column grants).
    kind: text('kind', { enum: ['personal', 'business'] }).notNull().default('business'),
    // Left over from the coaching features (D-136), like the three reservation columns below. Nothing reads them.
    coachingEnabled: boolean('coaching_enabled').notNull().default(false),
    // When the business takes bookings at all, for everyone (D-059), in its own time zone. Null = no limit.
    openingHours: jsonb('opening_hours').$type<WeeklyWindow[]>(),
    allowAdvanceReservations: boolean('allow_advance_reservations').notNull().default(false),
    paymentReminderHours: integer('payment_reminder_hours'),
    unpaidCancellationHours: integer('unpaid_cancellation_hours'),
    // Public profile shown on booking pages (D-071). The logo lives in the public `business-logos` bucket.
    logoPath: text('logo_path'),
    about: text('about'),
    websiteUrl: text('website_url'),
    contactEmail: text('contact_email'),
    // Their own color on booking pages, embeds and emails to guests, as #rrggbb (D-108). Null = ours. Pro and Team.
    brandColor: text('brand_color'),
    /** The host's own Google Analytics and Meta Pixel, for their booking pages only (D-164). Pro and Team. */
    googleAnalyticsId: text('google_analytics_id'),
    metaPixelId: text('meta_pixel_id'),
    /** Members can set up event types their colleagues host too (D-155). Up to the owner. */
    membersShare: boolean('members_share').notNull().default(true),
    createdBy: uuid('created_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('businesses_slug_key').on(t.slug),
    index('businesses_created_by_idx').on(t.createdBy),
    uniqueIndex('businesses_one_personal_key').on(t.createdBy).where(sql`${t.kind} = 'personal'`),
    check('businesses_kind', sql`${t.kind} in ('personal', 'business')`),
    check('businesses_slug_format', sql`${t.slug} ~ '^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$'`),
    check('businesses_name_length', sql`char_length(${t.name}) between 2 and 80`),
    check('businesses_opening_hours_array', sql`${t.openingHours} is null or jsonb_typeof(${t.openingHours}) = 'array'`),
    check('businesses_reservation_hours', sql`(${t.paymentReminderHours} is null or ${t.paymentReminderHours} between 1 and 720)
      and (${t.unpaidCancellationHours} is null or ${t.unpaidCancellationHours} between 1 and 720)
      and ${t.paymentReminderHours} > ${t.unpaidCancellationHours}`),
    check('businesses_logo_path_owner', sql`${t.logoPath} is null or split_part(${t.logoPath}, '/', 1) = ${t.id}::text`),
    check('businesses_profile_lengths', sql`char_length(${t.about}) <= 600 and char_length(${t.contactEmail}) <= 254`),
    check('businesses_brand_color', sql`${t.brandColor} ~ '^#[0-9a-f]{6}$'`),
    check('businesses_measuring', sql`${t.googleAnalyticsId} ~ '^G-[A-Z0-9]{6,16}$' and ${t.metaPixelId} ~ '^[0-9]{10,20}$'`),
    check('businesses_website_url', sql`${t.websiteUrl} is null or (char_length(${t.websiteUrl}) <= 200 and ${t.websiteUrl} ~ '^https?://')`),
  ],
)

/** One row per signed-in person. Created automatically when someone signs up. */
export const profiles = pgTable('profiles', {
  id: uuid('id')
    .primaryKey()
    .references(() => authUsers.id, { onDelete: 'cascade' }),
  fullName: text('full_name'),
  email: text('email'),
  avatarPath: text('avatar_path'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('profiles_avatar_path_owner', sql`${t.avatarPath} is null or split_part(${t.avatarPath}, '/', 1) = ${t.id}::text`),
])

/** The platform's Billing customer, separate from a business's Stripe Connect account. */
export const workspaceBillingCustomers = pgTable('workspace_billing_customers', {
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  livemode: boolean('livemode').notNull(),
  stripeCustomerId: text('stripe_customer_id').notNull(),
}, (t) => [
  primaryKey({ columns: [t.businessId, t.livemode] }),
  uniqueIndex('workspace_billing_customer_key').on(t.livemode, t.stripeCustomerId),
  check('workspace_billing_customer_id_format', sql`${t.stripeCustomerId} ~ '^cus_[A-Za-z0-9]+$'`),
])

/**
 * Plans the founder gives away (`complimentary` rows, added by hand), with their seats. The `stripe` rows
 * are from the monthly plans we no longer sell, and are ignored (D-086): what's paid for is in `licenses`.
 */
export const workspaceSubscriptions = pgTable('workspace_subscriptions', {
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  livemode: boolean('livemode').notNull(),
  source: text('source', { enum: ['stripe', 'complimentary'] }).notNull().default('stripe'),
  plan: text('plan', { enum: ['solo', 'team'] }).notNull(),
  billingInterval: text('billing_interval', { enum: ['year', 'month'] }),
  status: text('status').notNull(),
  seats: integer('seats').notNull().default(1),
  stripeSubscriptionId: text('stripe_subscription_id'),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.businessId, t.livemode] }),
  uniqueIndex('workspace_subscriptions_stripe_key').on(t.stripeSubscriptionId),
  check('workspace_subscriptions_source', sql`${t.source} in ('stripe', 'complimentary')`),
  check('workspace_subscriptions_plan', sql`${t.plan} in ('solo', 'team')`),
  check('workspace_subscriptions_interval', sql`${t.billingInterval} is null or ${t.billingInterval} in ('year', 'month')`),
  check('workspace_subscriptions_seats', sql`${t.seats} between 1 and 1000`),
  check('workspace_subscriptions_stripe_id', sql`(${t.source} = 'stripe') = (${t.stripeSubscriptionId} is not null) and (${t.stripeSubscriptionId} is null or ${t.stripeSubscriptionId} ~ '^sub_[A-Za-z0-9]+$')`),
])

/**
 * What was bought once and is kept for good: Pro for a personal account (D-083), or `seats` people for a
 * business's Team plan (D-086; buying more adds a row). Written only by the server: from a paid Stripe
 * Checkout, or a `complimentary` row the founder adds by hand. A full refund ends that row.
 */
export const licenses = pgTable('licenses', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  product: text('product', { enum: ['pro', 'team'] }).notNull().default('pro'),
  seats: integer('seats').notNull().default(1),
  source: text('source', { enum: ['stripe', 'complimentary'] }).notNull(),
  livemode: boolean('livemode').notNull(),
  status: text('status', { enum: ['active', 'refunded'] }).notNull().default('active'),
  // What was paid, after any discount.
  amountCents: integer('amount_cents').notNull().default(0),
  stripeCheckoutSessionId: text('stripe_checkout_session_id'),
  // None when a discount made it free.
  stripePaymentIntentId: text('stripe_payment_intent_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  refundedAt: timestamp('refunded_at', { withTimezone: true }),
}, (t) => [
  index('licenses_business_idx').on(t.businessId),
  uniqueIndex('licenses_checkout_session_key').on(t.stripeCheckoutSessionId),
  uniqueIndex('licenses_payment_intent_key').on(t.stripePaymentIntentId),
  check('licenses_product', sql`${t.product} in ('pro', 'team')`),
  check('licenses_seats', sql`${t.seats} between 1 and 500 and (${t.product} = 'team' or ${t.seats} = 1)`),
  check('licenses_source', sql`${t.source} in ('stripe', 'complimentary')`),
  check('licenses_status', sql`${t.status} in ('active', 'refunded') and (${t.status} = 'refunded') = (${t.refundedAt} is not null)`),
  check('licenses_amount', sql`${t.amountCents} >= 0`),
  check('licenses_stripe_ids', sql`(${t.source} = 'stripe') = (${t.stripeCheckoutSessionId} is not null) and (${t.stripePaymentIntentId} is null or ${t.source} = 'stripe')`),
])

/** A person's role inside one business. Staff seats are counted from active and invited rows (D-043, P-15). */
export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    role: memberRole('role').notNull(),
    status: memberStatus('status').notNull().default('active'),
    coaches: boolean('coaches').notNull().default(false),
    // Administrators need explicit delegation for financial actions (P-02).
    financial: boolean('financial').notNull().default(false),
    title: text('title'),
    // Left over from the coaching features (D-136): subjects, and how many clients they take.
    specialties: text('specialties').array().notNull().default(sql`'{}'::text[]`),
    maxClients: integer('max_clients'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('memberships_business_user_key').on(t.businessId, t.userId),
    index('memberships_user_idx').on(t.userId),
    check('memberships_specialties', sql`cardinality(${t.specialties}) <= 30 and array_position(${t.specialties}, null) is null`),
    check('memberships_max_clients', sql`${t.maxClients} is null or ${t.maxClients} between 0 and 1000`),
  ],
)

/** An owner's invitation to join their business (D-060). The link carries a random token; only its SHA-256
 *  hash is stored. Written only by the server; owners can read their business's invitations. */
export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    // Lower-cased. Only someone signed in with this email can accept.
    email: text('email').notNull(),
    role: memberRole('role').notNull(),
    coaches: boolean('coaches').notNull().default(true),
    title: text('title'),
    tokenHash: text('token_hash').notNull(),
    invitedBy: uuid('invited_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    acceptedBy: uuid('accepted_by').references(() => authUsers.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('invitations_token_hash_key').on(t.tokenHash),
    // One open invitation per person per business; inviting again replaces it.
    uniqueIndex('invitations_open_email_key').on(t.businessId, t.email).where(sql`${t.acceptedAt} is null`),
    index('invitations_email_idx').on(t.email),
    index('invitations_invited_by_idx').on(t.invitedBy),
    index('invitations_accepted_by_idx').on(t.acceptedBy),
    check('invitations_not_owner', sql`${t.role} <> 'owner'`),
    check('invitations_email_lower', sql`${t.email} = lower(${t.email}) and position('@' in ${t.email}) > 1`),
  ],
)

export interface PackageSessionFormat {
  name: string
  durationMinutes: number
  creditUnits: number
}

/** Reusable terms for future coaching purchases. Money is in cents and credits in hundredths. */
export const coachingPackages = pgTable('coaching_packages', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  kind: text('kind').$type<'fixed' | 'monthly'>().notNull(),
  termWeeks: integer('term_weeks'),
  creditUnits: integer('credit_units').notNull(),
  sessionFormats: jsonb('session_formats').$type<PackageSessionFormat[]>().notNull(),
  priceCents: integer('price_cents').notNull(),
  installmentCount: integer('installment_count'),
  installmentCadence: text('installment_cadence').$type<'weekly' | 'monthly'>(),
  // Null means any active coaching member of this business. Otherwise, use the selected members.
  eligibleCoachIds: uuid('eligible_coach_ids').array(),
  cancellationNoticeHours: integer('cancellation_notice_hours'),
  lateCancellation: text('late_cancellation').$type<'inherit' | 'preserve' | 'forfeit'>().notNull().default('inherit'),
  expiration: text('expiration').$type<'inherit' | 'end_of_term'>().notNull().default('inherit'),
  makeupExtensionDays: integer('makeup_extension_days'),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('coaching_packages_business_archive_idx').on(t.businessId, t.archivedAt),
  check('coaching_packages_name_length', sql`char_length(btrim(${t.name})) between 2 and 100`),
  check('coaching_packages_description_length', sql`char_length(${t.description}) <= 1000`),
  check('coaching_packages_term', sql`(${t.kind} = 'fixed' and ${t.termWeeks} is not null and ${t.termWeeks} between 1 and 260) or (${t.kind} = 'monthly' and ${t.termWeeks} is null)`),
  check('coaching_packages_credit_units', sql`${t.creditUnits} between 1 and 100000`),
  check('coaching_packages_price', sql`${t.priceCents} between 1 and 100000000`),
  check('coaching_packages_installments', sql`
    (${t.installmentCount} is null and ${t.installmentCadence} is null) or
    (${t.kind} = 'fixed' and ${t.installmentCount} is not null and ${t.installmentCount} between 2 and 24
     and ${t.installmentCadence} is not null and ${t.installmentCadence} in ('weekly', 'monthly')
     and ${t.priceCents} >= ${t.installmentCount})`),
  check('coaching_packages_formats', sql`
    case when jsonb_typeof(${t.sessionFormats}) = 'array' then
      jsonb_array_length(${t.sessionFormats}) between 1 and 10 and not jsonb_path_exists(
        ${t.sessionFormats},
        '$[*] ? (@.type() != "object" || !exists(@.name) || @.name.type() != "string" || @.name == "" || !exists(@.durationMinutes) || @.durationMinutes.type() != "number" || @.durationMinutes < 1 || @.durationMinutes > 480 || @.durationMinutes != @.durationMinutes.floor() || !exists(@.creditUnits) || @.creditUnits.type() != "number" || @.creditUnits < 1 || @.creditUnits > $allowance || @.creditUnits != @.creditUnits.floor())',
        jsonb_build_object('allowance', ${t.creditUnits})
      ) else false end`),
  check('coaching_packages_coach_ids', sql`${t.eligibleCoachIds} is null or (cardinality(${t.eligibleCoachIds}) between 1 and 200 and array_position(${t.eligibleCoachIds}, null) is null)`),
  check('coaching_packages_cancellation', sql`${t.cancellationNoticeHours} between 0 and 720`),
  check('coaching_packages_late_cancellation', sql`${t.lateCancellation} in ('inherit', 'preserve', 'forfeit')`),
  check('coaching_packages_expiration', sql`${t.expiration} in ('inherit', 'end_of_term')`),
  check('coaching_packages_makeups', sql`${t.makeupExtensionDays} between 0 and 365`),
])

export const coachingClients = pgTable('coaching_clients', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  email: text('email'),
  coachMembershipId: uuid('coach_membership_id').references(() => memberships.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('coaching_clients_business_id_key').on(t.businessId, t.id),
  index('coaching_clients_coach_idx').on(t.coachMembershipId),
  index('coaching_clients_business_name_idx').on(t.businessId, t.name),
  check('coaching_clients_name', sql`char_length(btrim(${t.name})) between 2 and 100`),
  check('coaching_clients_email', sql`char_length(${t.email}) <= 254`),
])

/** Contact records only. A guardian contact does not confer login or student access. */
export const clientGuardians = pgTable('client_guardians', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull(),
  clientId: uuid('client_id').notNull(),
  name: text('name').notNull(),
  relationship: text('relationship'),
  email: text('email'),
  phone: text('phone'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.businessId, t.clientId], foreignColumns: [coachingClients.businessId, coachingClients.id], name: 'client_guardians_client_fk' }).onDelete('cascade'),
  index('client_guardians_client_idx').on(t.businessId, t.clientId),
  check('client_guardians_name', sql`char_length(btrim(${t.name})) between 2 and 100`),
  check('client_guardians_contact', sql`(${t.email} is not null or ${t.phone} is not null) and char_length(coalesce(${t.email}, '')) <= 254 and char_length(coalesce(${t.phone}, '')) <= 40`),
  check('client_guardians_relationship', sql`char_length(${t.relationship}) <= 80`),
])

/**
 * Files staff keep on a client's record (D-070). The bytes live in the private `client-files` Storage
 * bucket at `path` (`{business_id}/{client_id}/{id}`); this row decides who may read them. A row starts
 * `pending` when the upload link is issued and becomes `ready` once the server has checked the upload.
 */
export const clientFiles = pgTable('client_files', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull(),
  clientId: uuid('client_id').notNull(),
  uploadedBy: uuid('uploaded_by').references(() => profiles.id, { onDelete: 'set null' }),
  fileName: text('file_name').notNull(),
  path: text('path').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes'),
  status: text('status', { enum: ['pending', 'ready'] }).notNull().default('pending'),
  /** Visible to the client's guardians in the family portal (D-073). Off by default. */
  sharedWithFamily: boolean('shared_with_family').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.businessId, t.clientId], foreignColumns: [coachingClients.businessId, coachingClients.id], name: 'client_files_client_fk' }).onDelete('cascade'),
  uniqueIndex('client_files_path_key').on(t.path),
  index('client_files_client_idx').on(t.businessId, t.clientId, t.createdAt),
  index('client_files_uploaded_by_idx').on(t.uploadedBy),
  check('client_files_name', sql`char_length(btrim(${t.fileName})) between 1 and 200`),
  check('client_files_status', sql`${t.status} in ('pending', 'ready')`),
  check('client_files_size', sql`${t.sizeBytes} is null or ${t.sizeBytes} between 1 and 26214400`),
  check('client_files_path', sql`${t.path} = ${t.businessId}::text || '/' || ${t.clientId}::text || '/' || ${t.id}::text`),
])

/**
 * A guardian's portal access to one client (D-073). Owners and administrators invite a guardian contact;
 * the link carries a random token whose hash is stored here. Accepting links the signed-in account
 * (`user_id`), which must use the invited email. Each switch limits what the guardian can see or do.
 * Written only by the server.
 */
export const familyAccess = pgTable('family_access', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull(),
  clientId: uuid('client_id').notNull(),
  guardianId: uuid('guardian_id').notNull().references(() => clientGuardians.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  userId: uuid('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  invitedBy: uuid('invited_by').references(() => profiles.id, { onDelete: 'set null' }),
  invitedAt: timestamp('invited_at', { withTimezone: true }).notNull().defaultNow(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  canViewSessions: boolean('can_view_sessions').notNull().default(true),
  canViewCredits: boolean('can_view_credits').notNull().default(true),
  canReschedule: boolean('can_reschedule').notNull().default(true),
  canBook: boolean('can_book').notNull().default(true),
}, (t) => [
  foreignKey({ columns: [t.businessId, t.clientId], foreignColumns: [coachingClients.businessId, coachingClients.id], name: 'family_access_client_fk' }).onDelete('cascade'),
  uniqueIndex('family_access_guardian_key').on(t.guardianId),
  uniqueIndex('family_access_token_key').on(t.tokenHash),
  index('family_access_user_idx').on(t.userId),
  index('family_access_client_idx').on(t.businessId, t.clientId),
  index('family_access_invited_by_idx').on(t.invitedBy),
  check('family_access_email', sql`${t.email} = lower(${t.email}) and char_length(${t.email}) between 3 and 254`),
  check('family_access_accepted_user', sql`(${t.acceptedAt} is null) = (${t.userId} is null)`),
])

/** Copy of the terms in force when staff assign a package to a client. */
export type AssignedPackageTerms = Pick<typeof coachingPackages.$inferSelect,
  'name' | 'description' | 'kind' | 'termWeeks' | 'creditUnits' | 'sessionFormats' | 'priceCents' |
  'installmentCount' | 'installmentCadence' | 'eligibleCoachIds' | 'cancellationNoticeHours' |
  'lateCancellation' | 'expiration' | 'makeupExtensionDays'>

export const clientPackages = pgTable('client_packages', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull(),
  clientId: uuid('client_id').notNull(),
  packageId: uuid('package_id').references(() => coachingPackages.id, { onDelete: 'set null' }),
  terms: jsonb('terms').$type<AssignedPackageTerms>().notNull(),
  assignedBy: uuid('assigned_by').references(() => authUsers.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.businessId, t.clientId], foreignColumns: [coachingClients.businessId, coachingClients.id], name: 'client_packages_client_fk' }).onDelete('cascade'),
  uniqueIndex('client_packages_business_client_id_key').on(t.businessId, t.clientId, t.id),
  index('client_packages_catalog_idx').on(t.packageId),
  index('client_packages_assigned_by_idx').on(t.assignedBy),
  check('client_packages_terms_object', sql`jsonb_typeof(${t.terms}) = 'object'`),
])

/** A price-free allowance for a fixed term or a single monthly service period. Dates are inclusive/exclusive. */
export const clientCreditPeriods = pgTable('client_credit_periods', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull(),
  clientId: uuid('client_id').notNull(),
  clientPackageId: uuid('client_package_id').notNull(),
  name: text('name').notNull(),
  kind: text('kind').$type<'fixed' | 'monthly'>().notNull(),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on').notNull(),
  creditUnits: integer('credit_units').notNull(),
  expiration: text('expiration').$type<'inherit' | 'end_of_term'>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.businessId, t.clientId, t.clientPackageId], foreignColumns: [clientPackages.businessId, clientPackages.clientId, clientPackages.id], name: 'client_credit_periods_package_fk' }).onDelete('cascade'),
  uniqueIndex('client_credit_periods_business_client_id_key').on(t.businessId, t.clientId, t.id),
  uniqueIndex('client_credit_periods_package_start_key').on(t.businessId, t.clientId, t.clientPackageId, t.startsOn),
  check('client_credit_periods_dates', sql`${t.startsOn} < ${t.endsOn}`),
  check('client_credit_periods_kind', sql`${t.kind} in ('fixed', 'monthly')`),
  check('client_credit_periods_units', sql`${t.creditUnits} between 1 and 100000`),
  check('client_credit_periods_expiration', sql`${t.expiration} in ('inherit', 'end_of_term')`),
])

export const OFFLINE_PAYMENT_METHODS = ['cash', 'check', 'bank_transfer', 'other'] as const
/** Offline methods are recorded by staff; `card` only by the server, from Stripe (D-076). */
export const PAYMENT_METHODS = [...OFFLINE_PAYMENT_METHODS, 'card'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

/**
 * A link a family uses to pay for a package by card (D-076). Staff create it for one credit period; the
 * link carries a random token whose hash is stored. Paying in instalments makes a Stripe subscription
 * on the business's account, recorded here, which stops after the last instalment. Written only by the
 * server; owners and administrators can read everything but the token hash.
 */
export const clientPaymentRequests = pgTable('client_payment_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull(),
  clientId: uuid('client_id').notNull(),
  periodId: uuid('period_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  /** Where the link was emailed, if anywhere. */
  sentTo: text('sent_to'),
  /** A guardian contact to invite to the family portal once a payment arrives (D-014). */
  inviteGuardianId: uuid('invite_guardian_id').references(() => clientGuardians.id, { onDelete: 'set null' }),
  invitedAt: timestamp('invited_at', { withTimezone: true }),
  allowInstalments: boolean('allow_instalments').notNull().default(true),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  /** Instalments: the Stripe subscription on the business's account, how many payments, and how it stands. */
  stripeAccountId: text('stripe_account_id'),
  stripeSubscriptionId: text('stripe_subscription_id'),
  planInstalments: integer('plan_instalments'),
  planCadence: text('plan_cadence').$type<'weekly' | 'monthly'>(),
  planStatus: text('plan_status').$type<'active' | 'past_due' | 'canceled' | 'completed'>(),
}, (t) => [
  foreignKey({ columns: [t.businessId, t.clientId, t.periodId], foreignColumns: [clientCreditPeriods.businessId, clientCreditPeriods.clientId, clientCreditPeriods.id], name: 'client_payment_requests_period_fk' }).onDelete('cascade'),
  uniqueIndex('client_payment_requests_token_key').on(t.tokenHash),
  uniqueIndex('client_payment_requests_subscription_key').on(t.stripeSubscriptionId),
  index('client_payment_requests_period_idx').on(t.businessId, t.clientId, t.periodId),
  index('client_payment_requests_guardian_idx').on(t.inviteGuardianId),
  index('client_payment_requests_created_by_idx').on(t.createdBy),
  check('client_payment_requests_sent_to', sql`${t.sentTo} is null or (${t.sentTo} = lower(${t.sentTo}) and char_length(${t.sentTo}) between 3 and 254)`),
  check('client_payment_requests_plan', sql`
    (${t.stripeSubscriptionId} is null and ${t.planInstalments} is null and ${t.planCadence} is null and ${t.planStatus} is null)
    or (${t.stripeSubscriptionId} is not null and ${t.stripeAccountId} is not null and ${t.planInstalments} between 2 and 24
      and ${t.planCadence} in ('weekly', 'monthly') and ${t.planStatus} in ('active', 'past_due', 'canceled', 'completed'))`),
])

export const clientCreditPayments = pgTable('client_credit_payments', {
  id: uuid('id').primaryKey(),
  businessId: uuid('business_id').notNull(),
  clientId: uuid('client_id').notNull(),
  periodId: uuid('period_id').notNull(),
  amountCents: integer('amount_cents').notNull(),
  method: text('method').$type<PaymentMethod>().notNull(),
  receivedOn: date('received_on').notNull(),
  reference: text('reference'),
  recordedBy: uuid('recorded_by').references(() => authUsers.id, { onDelete: 'set null' }),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  // Card payments (D-076): the link it came through, Stripe's ids (one per payment, so a payment is
  // never recorded twice), Stripe's fee, and anything refunded in Stripe afterwards.
  requestId: uuid('request_id').references(() => clientPaymentRequests.id, { onDelete: 'set null' }),
  stripePaymentIntentId: text('stripe_payment_intent_id'),
  stripeInvoiceId: text('stripe_invoice_id'),
  stripeFeeCents: integer('stripe_fee_cents'),
  refundedCents: integer('refunded_cents').notNull().default(0),
  refundedAt: timestamp('refunded_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('client_credit_payments_payment_intent_key').on(t.stripePaymentIntentId),
  uniqueIndex('client_credit_payments_invoice_key').on(t.stripeInvoiceId),
  index('client_credit_payments_request_idx').on(t.requestId),
  check('client_credit_payments_card', sql`(${t.method} = 'card') = (${t.stripePaymentIntentId} is not null or ${t.stripeInvoiceId} is not null)`),
  check('client_credit_payments_fee', sql`${t.stripeFeeCents} is null or ${t.stripeFeeCents} >= 0`),
  check('client_credit_payments_refunded', sql`${t.refundedCents} between 0 and ${t.amountCents} and (${t.refundedCents} = 0) = (${t.refundedAt} is null)`),
  foreignKey({ columns: [t.businessId, t.clientId, t.periodId], foreignColumns: [clientCreditPeriods.businessId, clientCreditPeriods.clientId, clientCreditPeriods.id], name: 'client_credit_payments_period_fk' }).onDelete('cascade'),
  index('client_credit_payments_period_idx').on(t.businessId, t.clientId, t.periodId),
  index('client_credit_payments_actor_idx').on(t.recordedBy),
  check('client_credit_payments_amount', sql`${t.amountCents} between 1 and 100000000`),
  check('client_credit_payments_method', sql`${t.method} in ('cash', 'check', 'bank_transfer', 'other', 'card')`),
  check('client_credit_payments_reference', sql`char_length(${t.reference}) <= 200`),
])

export const CREDIT_EVENT_KINDS = ['funded', 'reserved', 'released', 'used', 'forfeited', 'expired'] as const
export const clientCreditEvents = pgTable('client_credit_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull(),
  clientId: uuid('client_id').notNull(),
  periodId: uuid('period_id').notNull(),
  kind: text('kind').$type<(typeof CREDIT_EVENT_KINDS)[number]>().notNull(),
  creditUnits: integer('credit_units').notNull(),
  paymentId: uuid('payment_id').references(() => clientCreditPayments.id, { onDelete: 'cascade' }),
  bookingId: uuid('booking_id').references(() => bookings.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.businessId, t.clientId, t.periodId], foreignColumns: [clientCreditPeriods.businessId, clientCreditPeriods.clientId, clientCreditPeriods.id], name: 'client_credit_events_period_fk' }).onDelete('cascade'),
  index('client_credit_events_period_idx').on(t.businessId, t.clientId, t.periodId, t.createdAt),
  uniqueIndex('client_credit_events_payment_key').on(t.paymentId),
  uniqueIndex('client_credit_events_booking_kind_key').on(t.bookingId, t.kind),
  check('client_credit_events_kind', sql`${t.kind} in ('funded', 'reserved', 'released', 'used', 'forfeited', 'expired')`),
  check('client_credit_events_units', sql`${t.creditUnits} between 1 and 100000`),
  check('client_credit_events_payment', sql`(${t.kind} = 'funded') = (${t.paymentId} is not null)`),
])

/** A weekly working window in the coach's own time zone, in minutes after local midnight (0 = Sunday). */
export interface WeeklyWindow {
  day: number
  start: number
  end: number
}

/** A person's weekly hours, shared by every business they work with (D-057). Only they edit it. */
export const availabilitySchedules = pgTable(
  'availability_schedules',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    timezone: text('timezone').notNull(),
    weeklyHours: jsonb('weekly_hours').$type<WeeklyWindow[]>().notNull().default([]),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('availability_schedules_weekly_hours_array', sql`jsonb_typeof(${t.weeklyHours}) = 'array'`),
  ],
)

/**
 * The most bookings a person takes in all, whatever they're for and in every business they work with (D-160). Private to
 * them. Booking them locks their row, so two guests can't both get the last place.
 */
export const availabilityLimits = pgTable(
  'availability_limits',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    maxPerDay: integer('max_per_day'),
    maxPerWeek: integer('max_per_week'),
    maxPerMonth: integer('max_per_month'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('availability_limits_day', sql`${t.maxPerDay} is null or ${t.maxPerDay} between 1 and 100`),
    check('availability_limits_week', sql`${t.maxPerWeek} is null or ${t.maxPerWeek} between 1 and 500`),
    check('availability_limits_month', sql`${t.maxPerMonth} is null or ${t.maxPerMonth} between 1 and 2000`),
  ],
)

/** Blocks of time a person isn't available, for every business they work with (D-057). Private to them. */
export const availabilityTimeOff = pgTable(
  'availability_time_off',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('availability_time_off_user_idx').on(t.userId, t.startsAt),
    check('availability_time_off_order', sql`${t.endsAt} > ${t.startsAt}`),
    check('availability_time_off_note_length', sql`char_length(${t.note}) <= 200`),
  ],
)

export type TimeRange = { start: number; end: number }

/**
 * A person's hours on one date (D-089), used instead of their weekly hours for every business they work with.
 * Wall-clock minutes in their own time zone, like weekly hours. Private to them.
 */
export const availabilityDateHours = pgTable(
  'availability_date_hours',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    hours: jsonb('hours').$type<TimeRange[]>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.date] }),
    // Nested, because Postgres may check the length first and that fails on anything but an array.
    check('availability_date_hours_ranges', sql`case when jsonb_typeof(${t.hours}) = 'array' then jsonb_array_length(${t.hours}) between 1 and 10 else false end`),
  ],
)

/**
 * A person's arrangement with one business (D-057, D-059): their own weekly hours for that business
 * (null means their default hours), and which of their calendars its bookings go into (null = default).
 */
export const membershipAvailability = pgTable('membership_availability', {
  membershipId: uuid('membership_id')
    .primaryKey()
    .references(() => memberships.id, { onDelete: 'cascade' }),
  businessId: uuid('business_id')
    .notNull()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  offeredHours: jsonb('offered_hours').$type<WeeklyWindow[]>(),
  /** On this account. One that isn't theirs, or isn't connected any more, counts as no choice. */
  destinationAccountId: uuid('destination_account_id'),
  destinationCalendarId: text('destination_calendar_id'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('membership_availability_business_idx').on(t.businessId),
  check('membership_availability_offered_array', sql`${t.offeredHours} is null or jsonb_typeof(${t.offeredHours}) = 'array'`),
])

// zoom: a Zoom meeting is created on the host's own Zoom account for each booking (D-038).
// google_meet: the booking's event on the host's Google Calendar gets its own Meet link (D-078).
export const locationType = pgEnum('location_type', ['video_link', 'phone', 'in_person', 'zoom', 'google_meet'])
/** pending_payment holds the time while a guest pays, requested while the host decides (D-105); expired is a hold that ran out. */
export const BOOKING_STATUSES = ['requested', 'pending_payment', 'confirmed', 'cancelled', 'expired'] as const
export type BookingStatus = (typeof BOOKING_STATUSES)[number]
export const PAYMENT_STATUSES = ['not_required', 'pending', 'paid', 'refunded', 'refund_failed'] as const

/** A business-authored question on a booking page (D-056). */
export interface BookingQuestion {
  id: string
  label: string
  type: 'short' | 'paragraph' | 'single' | 'multiple'
  options: string[]
  required: boolean
}

/** A guest's answer, stored with a copy of the question so later edits don't change history. */
export interface BookingAnswer {
  questionId: string
  label: string
  value: string | string[]
}

/**
 * People on a team sorted by what they do or where they are, like Sales (D-152). Its page, at the business's own link plus
 * this one, lists the event types put in it. The link can't be an event type's too (see migration).
 */
export const teamGroups = pgTable('team_groups', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  about: text('about'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('team_groups_business_slug_key').on(t.businessId, t.slug),
  uniqueIndex('team_groups_business_name_key').on(t.businessId, sql`lower(${t.name})`),
  uniqueIndex('team_groups_id_business_key').on(t.id, t.businessId),
  check('team_groups_name_length', sql`char_length(${t.name}) between 2 and 60`),
  check('team_groups_slug_format', sql`${t.slug} ~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$'`),
  check('team_groups_about_length', sql`char_length(${t.about}) <= 600`),
])

/** Who's in each group. Someone can be in several. */
export const teamGroupMembers = pgTable('team_group_members', {
  groupId: uuid('group_id').notNull(),
  membershipId: uuid('membership_id').notNull(),
  businessId: uuid('business_id').notNull(),
  /** Runs the group (D-154): its people, page and event types. Owners and administrators do that anyway. */
  lead: boolean('lead').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.groupId, t.membershipId] }),
  foreignKey({ columns: [t.groupId, t.businessId], foreignColumns: [teamGroups.id, teamGroups.businessId], name: 'team_group_members_group_fk' }).onDelete('cascade'),
  foreignKey({ columns: [t.membershipId, t.businessId], foreignColumns: [memberships.id, memberships.businessId], name: 'team_group_members_membership_fk' }).onDelete('cascade'),
  index('team_group_members_membership_idx').on(t.membershipId),
  index('team_group_members_business_idx').on(t.businessId),
])

/** Links groups used to have, which still go to them, as with event types (D-099). Server only. */
export const oldGroupLinks = pgTable('old_group_links', {
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull(),
  groupId: uuid('group_id').notNull().references(() => teamGroups.id, { onDelete: 'cascade' }),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.businessId, t.slug] }), index('old_group_links_group_idx').on(t.groupId)])

/**
 * An event type that's set up once and given to people, who each get a copy with their own link (D-157). `settings` has a
 * booking page's own fields, by their names here. Copies keep whatever is in `locked_columns` the same as the template.
 * Only the server writes these.
 */
export const eventTypeTemplates = pgTable('event_type_templates', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  /** Each copy's link starts with this, and ends with the person's name. */
  slug: text('slug').notNull(),
  settings: jsonb('settings').$type<Record<string, unknown>>().notNull(),
  /** The parts that stay the same for everyone, as they're ticked on the form. */
  locked: text('locked').array().notNull(),
  /** The same as booking_pages columns, for the rule that keeps them the same (see migration). */
  lockedColumns: text('locked_columns').array().notNull(),
  /** Given to the whole team, whoever joins it later included. */
  everyone: boolean('everyone').notNull().default(false),
  createdBy: uuid('created_by').references(() => authUsers.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique('event_type_templates_id_business_key').on(t.id, t.businessId),
  index('event_type_templates_business_idx').on(t.businessId),
  index('event_type_templates_created_by_idx').on(t.createdBy),
  check('event_type_templates_settings_object', sql`jsonb_typeof(${t.settings}) = 'object'`),
])

/** Who a template is given to: one person, or a group and whoever joins it later. */
export const eventTypeTemplateTargets = pgTable('event_type_template_targets', {
  id: uuid('id').primaryKey().defaultRandom(),
  templateId: uuid('template_id').notNull(),
  businessId: uuid('business_id').notNull(),
  membershipId: uuid('membership_id'),
  groupId: uuid('group_id'),
}, (t) => [
  foreignKey({ columns: [t.templateId, t.businessId], foreignColumns: [eventTypeTemplates.id, eventTypeTemplates.businessId], name: 'event_type_template_targets_template_fk' }).onDelete('cascade'),
  foreignKey({ columns: [t.membershipId, t.businessId], foreignColumns: [memberships.id, memberships.businessId], name: 'event_type_template_targets_membership_fk' }).onDelete('cascade'),
  foreignKey({ columns: [t.groupId, t.businessId], foreignColumns: [teamGroups.id, teamGroups.businessId], name: 'event_type_template_targets_group_fk' }).onDelete('cascade'),
  uniqueIndex('event_type_template_targets_person_key').on(t.templateId, t.membershipId).where(sql`${t.membershipId} is not null`),
  uniqueIndex('event_type_template_targets_group_key').on(t.templateId, t.groupId).where(sql`${t.groupId} is not null`),
  index('event_type_template_targets_membership_idx').on(t.membershipId),
  index('event_type_template_targets_group_idx').on(t.groupId),
  index('event_type_template_targets_business_idx').on(t.businessId),
  check('event_type_template_targets_one', sql`num_nonnulls(${t.membershipId}, ${t.groupId}) = 1`),
])

/** A public page guests use to book a call with one coach (D-049, first slice of P-21). */
export const bookingPages = pgTable(
  'booking_pages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    // The one coach who takes these calls. Null = the people in booking_page_hosts: any of them who's free (D-061)…
    hostMembershipId: uuid('host_membership_id').references(() => memberships.id, { onDelete: 'cascade' }),
    // …or all of them together, at times they're all free (D-095).
    needsEveryone: boolean('needs_everyone').notNull().default(false),
    /** Guests can choose which of the people taking turns they meet, instead of getting whoever's free (D-150). */
    guestPicks: boolean('guest_picks').notNull().default(false),
    /** The group whose page it's on too (D-152). */
    groupId: uuid('group_id').references((): AnyPgColumn => teamGroups.id, { onDelete: 'set null' }),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    durationMinutes: integer('duration_minutes').notNull(),
    // The lengths guests choose from (D-100), each with its price. Empty means it has the one length above.
    lengths: jsonb('lengths').$type<{ minutes: number; priceCents: number | null }[]>().notNull().default([]),
    locationType: locationType('location_type').notNull().default('video_link'),
    // The meeting link, phone instructions or address, shown to the guest once booked.
    locationDetail: text('location_detail'),
    minNoticeMinutes: integer('min_notice_minutes').notNull().default(240),
    windowDays: integer('window_days').notNull().default(30),
    bufferBeforeMinutes: integer('buffer_before_minutes').notNull().default(0),
    bufferAfterMinutes: integer('buffer_after_minutes').notNull().default(0),
    // The most bookings of this kind each host takes on one day of theirs (D-090). Null means no limit.
    maxPerDay: integer('max_per_day'),
    /** The same for a week and a month (D-160). */
    maxPerWeek: integer('max_per_week'),
    maxPerMonth: integer('max_per_month'),
    active: boolean('active').notNull().default(true),
    // Paid calls (D-056): null means free. Whole US cents.
    priceCents: integer('price_cents'),
    // Guests who cancel at least this long before the call get a full refund.
    refundCutoffHours: integer('refund_cutoff_hours').notNull().default(24),
    /** The host's own words about cancelling (D-161). Guests see it before they book. */
    cancelPolicy: text('cancel_policy'),
    questions: jsonb('questions').$type<BookingQuestion[]>().notNull().default([]),
    // Whether guests get the optional "anything else?" note (D-064).
    askNotes: boolean('ask_notes').notNull().default(true),
    /** Guests can bring other people along (D-101). */
    allowOthers: boolean('allow_others').notNull().default(false),
    // Group events (D-102): how many guests can take the same time. Null means one at a time.
    places: integer('places'),
    /** Guests ask for a time, and it's only booked once the host says yes (D-105). */
    needsApproval: boolean('needs_approval').notNull().default(false),
    /** When this event type can be booked, in each host's own time zone, instead of their usual hours. Null uses those (D-103). */
    hours: jsonb('hours').$type<WeeklyWindow[]>(),
    /** When guests are reminded, in minutes before it starts, and the host's own words in the email (D-104). Null is a day before; empty is never. */
    reminders: integer('reminders').array(),
    reminderNote: text('reminder_note'),
    /** Emails it sends guests by itself, in the host's own words (D-158). */
    emails: jsonb('emails').$type<AutoEmail[]>().notNull().default([]),
    /** Where guests go once they've booked (D-162): a page of the host's own, or null for ours, which can have links of theirs. */
    afterUrl: text('after_url'),
    afterLinks: jsonb('after_links').$type<AfterLink[]>().notNull().default([]),
    /** Left off its owner's public page (D-137). Its own link still works. */
    unlisted: boolean('unlisted').notNull().default(false),
    /** Not an event type: one client link's own settings (D-138). Only its link opens it, and only whoever runs it can see it (see migration). */
    forClientLink: boolean('for_client_link').notNull().default(false),
    /** The exact times its host picked for it, instead of any usual hours (D-167). Only on links. */
    openTimes: jsonb('open_times').$type<OpenTime[]>(),
    /** Its host's copy of a template (D-157). Null for everything else, and once the template is taken back. */
    templateId: uuid('template_id').references((): AnyPgColumn => eventTypeTemplates.id, { onDelete: 'set null' }),
    /** Nothing can start from this moment on: midnight after a client link's last day (D-138). */
    bookableUntil: timestamp('bookable_until', { withTimezone: true }),
    // Put away by its owner (D-082): off, and out of the way, but its bookings and link are kept.
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Several people can answer a poll (D-170), so its meeting can have places.
    check('booking_pages_for_link', sql`not ${t.forClientLink} or (${t.unlisted} and ${t.archivedAt} is null)`),
    check('booking_pages_open_times', sql`${t.openTimes} is null or (${t.forClientLink} and jsonb_typeof(${t.openTimes}) = 'array')`),
    check('booking_pages_needs_everyone', sql`not ${t.needsEveryone} or ${t.hostMembershipId} is null`),
    check('booking_pages_guest_picks', sql`not ${t.guestPicks} or (${t.hostMembershipId} is null and not ${t.needsEveryone} and ${t.places} is null and not ${t.forClientLink})`),
    check('booking_pages_archived_off', sql`${t.archivedAt} is null or not ${t.active}`),
    check('booking_pages_price', sql`${t.priceCents} is null or ${t.priceCents} between 50 and 1000000`),
    check('booking_pages_refund_cutoff', sql`${t.refundCutoffHours} between 0 and 720`),
    // Members can write these without going through our form, and guests are sent there.
    check('booking_pages_after_url', sql`${t.afterUrl} ~ '^https://[^[:space:]]+$' and char_length(${t.afterUrl}) <= 2000`),
    check('booking_pages_after_links', sql`jsonb_typeof(${t.afterLinks}) = 'array' and jsonb_array_length(${t.afterLinks}) <= 3 and jsonb_array_length(${t.afterLinks}) = jsonb_array_length(jsonb_path_query_array(${t.afterLinks}, 'strict $[*] ? (@.url like_regex "^https://" && @.label like_regex "^.{1,60}$")', '{}', true)) and char_length(${t.afterLinks}::text) <= 8000`),
    check('booking_pages_cancel_policy', sql`char_length(${t.cancelPolicy}) between 1 and 600`),
    check('booking_pages_questions_array', sql`jsonb_typeof(${t.questions}) = 'array'`),
    check('booking_pages_reminders', sql`${t.reminders} is null or (cardinality(${t.reminders}) <= 3 and array_position(${t.reminders}, null) is null and 30 <= all (${t.reminders}) and 43200 >= all (${t.reminders}))`),
    // Members can write this without going through our form, and one the 15-minute job can't read would stop everyone's.
    check('booking_pages_emails', sql`jsonb_typeof(${t.emails}) = 'array' and jsonb_array_length(${t.emails}) <= 10 and jsonb_array_length(${t.emails}) = jsonb_array_length(jsonb_path_query_array(${t.emails}, 'strict $[*] ? (@.id like_regex "^[a-z0-9-]{1,40}$" && @.on like_regex "^(booked|before|after|cancelled|no_show)$" && @.minutes >= 0 && @.minutes <= 43200 && @.since >= 0 && @.since <= 4102444800000 && @.subject.type() == "string" && @.body.type() == "string")', '{}', true))`),
    check('booking_pages_reminder_note_length', sql`char_length(${t.reminderNote}) between 1 and 500`),
    check('booking_pages_hours_array', sql`${t.hours} is null or jsonb_typeof(${t.hours}) = 'array'`),
    check('booking_pages_places', sql`${t.places} is null or (${t.places} between 2 and 50 and ${t.lengths} = '[]'::jsonb)`),
    check('booking_pages_needs_approval', sql`not ${t.needsApproval} or ${t.places} is null`),
    check('booking_pages_lengths_array', sql`jsonb_typeof(${t.lengths}) = 'array'`),
    uniqueIndex('booking_pages_business_slug_key').on(t.businessId, t.slug),
    index('booking_pages_host_idx').on(t.hostMembershipId),
    // One copy each.
    uniqueIndex('booking_pages_template_host_key').on(t.templateId, t.hostMembershipId).where(sql`${t.templateId} is not null`),
    check('booking_pages_template_copy', sql`${t.templateId} is null or (${t.hostMembershipId} is not null and not ${t.forClientLink})`),
    index('booking_pages_group_idx').on(t.groupId).where(sql`${t.groupId} is not null`),
    check('booking_pages_slug_format', sql`${t.slug} ~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$'`),
    check('booking_pages_title_length', sql`char_length(${t.title}) between 2 and 80`),
    check('booking_pages_description_length', sql`char_length(${t.description}) <= 1000`),
    check('booking_pages_duration', sql`${t.durationMinutes} between 5 and 480`),
    check('booking_pages_notice', sql`${t.minNoticeMinutes} between 0 and 43200`),
    check('booking_pages_max_per_day', sql`${t.maxPerDay} is null or ${t.maxPerDay} between 1 and 100`),
    check('booking_pages_max_per_week', sql`${t.maxPerWeek} is null or ${t.maxPerWeek} between 1 and 500`),
    check('booking_pages_max_per_month', sql`${t.maxPerMonth} is null or ${t.maxPerMonth} between 1 and 2000`),
    check('booking_pages_window', sql`${t.windowDays} between 1 and 365`),
    check('booking_pages_buffers', sql`${t.bufferBeforeMinutes} between 0 and 240 and ${t.bufferAfterMinutes} between 0 and 240`),
  ],
)

/**
 * Links that have been changed (D-099), so the old address can send people to the new one. The database fills
 * these in whenever a link changes, and refuses to give one to anybody else (see migration). Server only.
 */
export const oldBusinessLinks = pgTable('old_business_links', {
  slug: text('slug').primaryKey(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('old_business_links_business_idx').on(t.businessId, t.changedAt)])

export const oldPageLinks = pgTable('old_page_links', {
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull(),
  bookingPageId: uuid('booking_page_id').notNull().references(() => bookingPages.id, { onDelete: 'cascade' }),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.businessId, t.slug] }), index('old_page_links_page_idx').on(t.bookingPageId)])

/**
 * Money off whatever a business charges for (D-171): a percentage or an amount, up to a last day and a number of uses. Uses
 * are counted from what was bought with it, never kept here. Only the server reads and writes these.
 */
export const discountCodes = pgTable('discount_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  /** In capitals, whatever they type. */
  code: text('code').notNull(),
  percentOff: integer('percent_off'),
  amountOffCents: integer('amount_off_cents'),
  /** The moment after its last day, or null for no last day. */
  endsAt: timestamp('ends_at', { withTimezone: true }),
  /** Null means as many as they like. */
  maxUses: integer('max_uses'),
  /** Turned off by the host. */
  endedAt: timestamp('ended_at', { withTimezone: true }),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('discount_codes_code_key').on(t.businessId, t.code),
  index('discount_codes_created_by_idx').on(t.createdBy),
  check('discount_codes_code', sql`${t.code} ~ '^[A-Z0-9][A-Z0-9-]{2,29}$'`),
  check('discount_codes_off', sql`num_nonnulls(${t.percentOff}, ${t.amountOffCents}) = 1 and coalesce(${t.percentOff}, 1) between 1 and 100 and coalesce(${t.amountOffCents}, 1) between 1 and 1000000`),
  check('discount_codes_max_uses', sql`${t.maxUses} is null or ${t.maxUses} between 1 and 100000`),
])

/**
 * A private link one person books their sessions with (D-137), at /c/<token>, with settings of its own in
 * `booking_pages` (D-138). How many are used is counted from its bookings, never stored. Server-only: no API access.
 */
export const clientLinks = pgTable(
  'client_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    bookingPageId: uuid('booking_page_id')
      .notNull()
      .references(() => bookingPages.id, { onDelete: 'cascade' }),
    /** A one-off meeting (D-167): whoever opens it can book it, once. */
    oneOff: boolean('one_off').notNull().default(false),
    /** Who it's for. Nobody in particular for a one-off. */
    guestName: text('guest_name'),
    guestEmail: text('guest_email'),
    /** Null means as many as they like. */
    sessions: integer('sessions'),
    /** Not used since links got their own settings (D-138). */
    minutes: integer('minutes'),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** Turned off: nothing more can be booked with it. */
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [
    index('client_links_business_idx').on(t.businessId, t.createdAt),
    uniqueIndex('client_links_page_key').on(t.bookingPageId),
    index('client_links_created_by_idx').on(t.createdBy),
    check('client_links_one_off', sql`case when ${t.oneOff} then ${t.sessions} is not distinct from 1 else ${t.guestName} is not null and ${t.guestEmail} is not null end`),
    check('client_links_sessions', sql`${t.sessions} between 1 and 100`),
    check('client_links_minutes', sql`${t.minutes} is null or ${t.minutes} between 5 and 480`),
    check('client_links_guest_name_length', sql`char_length(${t.guestName}) between 1 and 120`),
    check('client_links_guest_email_length', sql`char_length(${t.guestEmail}) between 3 and 254`),
  ],
)

/**
 * Something people can pay for without choosing a time: a package of sessions they book afterwards (D-172), or just a payment
 * (D-173). A package's sessions are set up in its own row in `booking_pages`, which each buyer gets a copy of. Server only.
 */
export const offers = pgTable('offers', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  /** What a payment is for. A package says it on its sessions. */
  description: text('description'),
  priceCents: integer('price_cents').notNull(),
  /** How many sessions a package has. Null for a payment. */
  sessions: integer('sessions'),
  bookingPageId: uuid('booking_page_id').references(() => bookingPages.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** Turned off: nobody else can buy it. */
  endedAt: timestamp('ended_at', { withTimezone: true }),
}, (t) => [
  index('offers_business_idx').on(t.businessId, t.createdAt),
  uniqueIndex('offers_page_key').on(t.bookingPageId),
  index('offers_created_by_idx').on(t.createdBy),
  check('offers_title_length', sql`char_length(${t.title}) between 1 and 80`),
  check('offers_description_length', sql`char_length(${t.description}) <= 1000`),
  check('offers_price', sql`${t.priceCents} between 50 and 5000000`),
  check('offers_sessions', sql`(${t.sessions} is null) = (${t.bookingPageId} is null) and coalesce(${t.sessions}, 1) between 1 and 100`),
])

/**
 * One person buying one of those (D-172). It says what it was and what they paid, whatever happens to the offer later.
 * Server only.
 */
export const purchases = pgTable('purchases', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  offerId: uuid('offer_id').references(() => offers.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  sessions: integer('sessions'),
  buyerName: text('buyer_name').notNull(),
  buyerEmail: text('buyer_email').notNull(),
  /** What they pay, after any discount. 0 when a code covered all of it. */
  priceCents: integer('price_cents').notNull(),
  discountCodeId: uuid('discount_code_id').references(() => discountCodes.id, { onDelete: 'set null' }),
  discountCents: integer('discount_cents'),
  status: text('status').$type<'pending' | 'paid' | 'refunded' | 'expired'>().notNull().default('pending'),
  stripeAccountId: text('stripe_account_id'),
  stripeCheckoutSessionId: text('stripe_checkout_session_id'),
  stripePaymentIntentId: text('stripe_payment_intent_id'),
  /** The private link a package's buyer books with (D-137). */
  clientLinkId: uuid('client_link_id').references(() => clientLinks.id, { onDelete: 'set null' }),
  refundedCents: integer('refunded_cents').notNull().default(0),
  /** While they're at Stripe: when that page stops working. */
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('purchases_business_idx').on(t.businessId, t.createdAt),
  index('purchases_offer_idx').on(t.offerId),
  index('purchases_discount_code_idx').on(t.discountCodeId).where(sql`${t.discountCodeId} is not null`),
  index('purchases_client_link_idx').on(t.clientLinkId).where(sql`${t.clientLinkId} is not null`),
  uniqueIndex('purchases_checkout_key').on(t.stripeCheckoutSessionId),
  index('purchases_payment_idx').on(t.stripePaymentIntentId).where(sql`${t.stripePaymentIntentId} is not null`),
  check('purchases_status', sql`${t.status} in ('pending', 'paid', 'refunded', 'expired')`),
  check('purchases_amounts', sql`${t.priceCents} >= 0 and coalesce(${t.discountCents}, 1) > 0 and ${t.refundedCents} between 0 and ${t.priceCents}`),
  check('purchases_buyer_name_length', sql`char_length(${t.buyerName}) between 1 and 120`),
  check('purchases_buyer_email_length', sql`char_length(${t.buyerEmail}) between 3 and 254`),
])

/** One thing on an invoice: what it is, how many, and what each costs. */
export interface InvoiceLine { what: string; quantity: number; cents: number }

/**
 * A bill for one person, made on the business's own Stripe account (D-174). Stripe has the invoice itself; this is what the
 * business sees of it here. Server only.
 */
export const invoices = pgTable('invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  clientName: text('client_name').notNull(),
  clientEmail: text('client_email').notNull(),
  lines: jsonb('lines').$type<InvoiceLine[]>().notNull(),
  totalCents: integer('total_cents').notNull(),
  /** What the client reads with it. */
  note: text('note'),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  /** 'draft' only while it's being made. The rest are Stripe's own words. */
  status: text('status').$type<'draft' | 'open' | 'paid' | 'void' | 'uncollectible'>().notNull().default('draft'),
  stripeAccountId: text('stripe_account_id').notNull(),
  stripeInvoiceId: text('stripe_invoice_id'),
  /** Stripe's number for it, which the client sees too. */
  number: text('number'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('invoices_business_idx').on(t.businessId, t.createdAt),
  uniqueIndex('invoices_stripe_invoice_key').on(t.stripeInvoiceId),
  index('invoices_created_by_idx').on(t.createdBy),
  check('invoices_client_name_length', sql`char_length(${t.clientName}) between 1 and 120`),
  check('invoices_client_email_length', sql`char_length(${t.clientEmail}) between 3 and 254`),
  check('invoices_note_length', sql`char_length(${t.note}) <= 1000`),
  check('invoices_total', sql`${t.totalCents} between 50 and 5000000`),
  check('invoices_status', sql`${t.status} in ('draft', 'open', 'paid', 'void', 'uncollectible') and (${t.status} = 'draft' or ${t.stripeInvoiceId} is not null)`),
])

/** What a business's own software can be told about (D-175). */
export type WebhookEvent = 'booking.created' | 'booking.moved' | 'booking.cancelled'

/**
 * What Zapier uses to hear about a business's bookings (D-176). Shown to whoever makes it once; we keep only a fingerprint of
 * it. The database deletes someone's keys when they stop being an owner or administrator there. Server only.
 */
export const apiKeys = pgTable('api_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  /** SHA-256 of the key. */
  hash: text('hash').notNull(),
  /** Its last four characters, to tell one from another. */
  ending: text('ending').notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('api_keys_hash_unique').on(t.hash),
  index('api_keys_business_idx').on(t.businessId),
  index('api_keys_created_by_idx').on(t.createdBy),
  check('api_keys_shape', sql`char_length(${t.hash}) = 64 and char_length(${t.ending}) = 4`),
])

/** An address of a business's own that we tell about its bookings (D-175). Server only. */
export const webhooks = pgTable('webhooks', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  events: text('events').array().$type<WebhookEvent[]>().notNull(),
  /** What we sign with, encrypted. */
  secret: text('secret').notNull(),
  /** Since when nothing has got through. Null while it works. */
  failingSince: timestamp('failing_since', { withTimezone: true }),
  offAt: timestamp('off_at', { withTimezone: true }),
  /** 'failing' and 'gone' (it said so itself) are ours to say, and 'asked' is someone's choice. */
  offReason: text('off_reason').$type<'asked' | 'failing' | 'gone'>(),
  /** Set when other software asked for it with a key (D-176). Those go when the key does, and people don't see them listed. */
  apiKeyId: uuid('api_key_id').references(() => apiKeys.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('webhooks_business_idx').on(t.businessId),
  index('webhooks_created_by_idx').on(t.createdBy),
  index('webhooks_api_key_idx').on(t.apiKeyId).where(sql`${t.apiKeyId} is not null`),
  check('webhooks_url_length', sql`char_length(${t.url}) between 9 and 2000`),
  check('webhooks_events', sql`cardinality(${t.events}) > 0 and ${t.events} <@ array['booking.created', 'booking.moved', 'booking.cancelled']`),
  check('webhooks_off', sql`(${t.offAt} is null) = (${t.offReason} is null) and ${t.offReason} in ('asked', 'failing', 'gone')`),
])

/** One thing to tell one address. What it says is kept only until it's been delivered or given up on. Server only. */
export const webhookDeliveries = pgTable('webhook_deliveries', {
  /** The same each time it's tried, so their software can tell when it has had it before. */
  id: uuid('id').primaryKey().defaultRandom(),
  webhookId: uuid('webhook_id').notNull().references(() => webhooks.id, { onDelete: 'cascade' }),
  event: text('event').$type<WebhookEvent>().notNull(),
  /** Who booked, for the list. */
  about: text('about').notNull(),
  body: text('body'),
  attempts: integer('attempts').notNull().default(0),
  /** Null once it's settled. */
  nextTryAt: timestamp('next_try_at', { withTimezone: true }),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  /** What came back last: "It answered 500". */
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('webhook_deliveries_webhook_idx').on(t.webhookId, t.createdAt),
  index('webhook_deliveries_due_idx').on(t.nextTryAt).where(sql`${t.nextTryAt} is not null`),
  index('webhook_deliveries_created_idx').on(t.createdAt),
  check('webhook_deliveries_settled', sql`(${t.nextTryAt} is null) = (${t.body} is null)`),
])

/**
 * Times offered to several people, who say which of them they can make (D-170). The host then books one. The meeting's own
 * settings are a row in `booking_pages`, as with a client link. Server only.
 */
export const polls = pgTable('polls', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  bookingPageId: uuid('booking_page_id').notNull().references(() => bookingPages.id, { onDelete: 'cascade' }),
  /** When each one starts, like "2027-01-12T09:30:00.000Z", in order. */
  times: jsonb('times').$type<string[]>().notNull(),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** Set while its chosen time is being booked, so that can’t happen twice. */
  bookedAt: timestamp('booked_at', { withTimezone: true }),
}, (t) => [
  index('polls_business_idx').on(t.businessId, t.createdAt),
  uniqueIndex('polls_page_key').on(t.bookingPageId),
  index('polls_created_by_idx').on(t.createdBy),
  check('polls_times', sql`jsonb_typeof(${t.times}) = 'array' and jsonb_array_length(${t.times}) between 1 and 30`),
])

/** What one person said to a poll (D-170). Answering again changes it. Server only. */
export const pollVotes = pgTable('poll_votes', {
  id: uuid('id').primaryKey().defaultRandom(),
  pollId: uuid('poll_id').notNull().references(() => polls.id, { onDelete: 'cascade' }),
  guestName: text('guest_name').notNull(),
  guestEmail: text('guest_email').notNull(),
  guestTimezone: text('guest_timezone'),
  /** The times they can make. None when nothing suits them. */
  times: jsonb('times').$type<string[]>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // One answer each. Emails are saved in lower case.
  uniqueIndex('poll_votes_guest_key').on(t.pollId, t.guestEmail),
  check('poll_votes_email', sql`${t.guestEmail} = lower(${t.guestEmail}) and char_length(${t.guestEmail}) between 3 and 254`),
  check('poll_votes_name_length', sql`char_length(${t.guestName}) between 1 and 120`),
  check('poll_votes_times', sql`jsonb_typeof(${t.times}) = 'array' and jsonb_array_length(${t.times}) <= 30`),
])

/** A booked call. The database refuses overlapping confirmed bookings for the same host (see migration). */
export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    bookingPageId: uuid('booking_page_id').references(() => bookingPages.id, { onDelete: 'set null' }),
    hostMembershipId: uuid('host_membership_id')
      .notNull()
      .references(() => memberships.id, { onDelete: 'cascade' }),
    // Meetings with several hosts (D-095) have one main row, which the guest, payment and emails belong to, and
    // a row like this for each other host, pointing at it. It holds that person's time and their calendar event.
    // A trigger keeps its time, status and link the same as the main row's (see migration).
    mainBookingId: uuid('main_booking_id').references((): AnyPgColumn => bookings.id, { onDelete: 'cascade' }),
    // Group events (D-102). One row, with `places`, is the session: it holds the host's time like any booking, has
    // the meeting link and calendar event, and belongs to no guest. Each guest's place is a row of its own that
    // points at it. The database gives places their host, time and link, refuses more than there's room for, and
    // ends the session with its last place (see migration).
    places: integer('places'),
    sessionId: uuid('session_id').references((): AnyPgColumn => bookings.id, { onDelete: 'cascade' }),
    // The person hosting, across all their businesses (D-057). The double-booking guard uses this.
    hostUserId: uuid('host_user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    status: text('status', { enum: BOOKING_STATUSES }).notNull().default('confirmed'),
    // While requested or pending_payment, the time is held until this moment.
    holdExpiresAt: timestamp('hold_expires_at', { withTimezone: true }),
    // Bookings that began as a request (D-105): when the host said yes, and when we told people it ran out.
    needsApproval: boolean('needs_approval').notNull().default(false),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    lapseToldAt: timestamp('lapse_told_at', { withTimezone: true }),
    // Booked with a client link (D-137), which this uses up one session of for as long as it's confirmed.
    clientLinkId: uuid('client_link_id').references((): AnyPgColumn => clientLinks.id, { onDelete: 'set null' }),
    // Who booked it for the guest, when they didn't do it themselves (D-106).
    addedBy: uuid('added_by').references(() => profiles.id, { onDelete: 'set null' }),
    paymentStatus: text('payment_status', { enum: PAYMENT_STATUSES }).notNull().default('not_required'),
    priceCents: integer('price_cents'),
    /** The code they used (D-171), and what it took off. `priceCents` is what's left to pay, or null if that's nothing. */
    discountCodeId: uuid('discount_code_id').references((): AnyPgColumn => discountCodes.id, { onDelete: 'set null' }),
    discountCents: integer('discount_cents'),
    stripeAccountId: text('stripe_account_id'),
    stripeCheckoutSessionId: text('stripe_checkout_session_id'),
    stripePaymentIntentId: text('stripe_payment_intent_id'),
    refundCutoffHours: integer('refund_cutoff_hours').notNull().default(24),
    /** What the guest was shown when they booked (D-161), whatever the event type says now. */
    cancelPolicy: text('cancel_policy'),
    answers: jsonb('answers').$type<BookingAnswer[]>().notNull().default([]),
    reminderSentAt: timestamp('reminder_sent_at', { withTimezone: true }),
    /** Only reminders closer than this many minutes before it starts are still to come (D-104). Null: none has gone out. */
    reminderMinutes: integer('reminder_minutes'),
    /** Their host says the guest never came (D-158). */
    noShowAt: timestamp('no_show_at', { withTimezone: true }),
    cancelledBy: text('cancelled_by', { enum: ['guest', 'business'] }),
    // What the host told the guest when cancelling (D-082).
    cancellationNote: text('cancellation_note'),
    guestName: text('guest_name').notNull(),
    guestEmail: text('guest_email'),
    // Asked for when the booking is a phone call (D-091), as they typed it.
    guestPhone: text('guest_phone'),
    guestNotes: text('guest_notes'),
    /** Email addresses of people the guest is bringing (D-101). They hear about the booking but can't change it. */
    otherGuests: text('other_guests').array().notNull().default(sql`'{}'`),
    guestTimezone: text('guest_timezone'),
    locationType: locationType('location_type').notNull(),
    locationDetail: text('location_detail'),
    // The booking on the host's calendar: which of their accounts, which calendar and the event there. The last two are
    // named after Google because it came first. No reference: an account keeps its ID when it's connected again (D-177).
    calendarAccountId: uuid('calendar_account_id'),
    hostCalendarId: text('google_calendar_id'),
    hostEventId: text('google_event_id'),
    calendarSyncError: text('calendar_sync_error'),
    // A calendar change that didn't go through: how often we've tried, and when to try again (D-092).
    calendarAttempts: integer('calendar_attempts').notNull().default(0),
    calendarRetryAt: timestamp('calendar_retry_at', { withTimezone: true }),
    // How this reaches the guest's own calendar (D-087): the host's calendar invited them ('google', whichever kind it is),
    // or our emails carry a calendar file.
    guestInvite: text('guest_invite', { enum: ['google', 'file'] }),
    // Zoom pages (D-038): the meeting on the host's Zoom account; its join link is in location_detail.
    zoomMeetingId: text('zoom_meeting_id'),
    // A Zoom change that didn't go through, tried again like the calendar's (D-109).
    zoomAttempts: integer('zoom_attempts').notNull().default(0),
    zoomRetryAt: timestamp('zoom_retry_at', { withTimezone: true }),
    // Why this booking has no Zoom or Google Meet link, for the host.
    meetingError: text('meeting_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    /** How many times it's been moved to another time, since D-146. */
    moves: integer('moves').notNull().default(0),
    // Left over from the coaching features (D-136), down to unpaid_cancelled. Only old coaching sessions have a
    // coaching_client_id, and the app hides or leaves out bookings that do.
    coachingClientId: uuid('coaching_client_id'),
    creditPeriodId: uuid('credit_period_id'),
    creditUnits: integer('credit_units'),
    creditNoticeHours: integer('credit_notice_hours'),
    creditLateCancellation: text('credit_late_cancellation').$type<'preserve' | 'forfeit'>(),
    creditCancellationOutcome: text('credit_cancellation_outcome').$type<'released' | 'forfeited'>(),
    attendedAt: timestamp('attended_at', { withTimezone: true }),
    coachingSeriesId: uuid('coaching_series_id'),
    creditCoveredAt: timestamp('credit_covered_at', { withTimezone: true }),
    paymentReminderHours: integer('payment_reminder_hours'),
    paymentReminderSentAt: timestamp('payment_reminder_sent_at', { withTimezone: true }),
    unpaidCancellationHours: integer('unpaid_cancellation_hours'),
    unpaidCancelled: boolean('unpaid_cancelled').notNull().default(false),
    // Finances (D-074): when a paid call's money arrived, and Stripe's fee for it (null until fetched).
    paidAt: timestamp('paid_at', { withTimezone: true }),
    stripeFeeCents: integer('stripe_fee_cents'),
    // Left over from the coaching features (D-136): a first call booked from an inquiry. Otherwise an ordinary booking.
    inquiryId: uuid('inquiry_id').references((): AnyPgColumn => inquiries.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('bookings_inquiry_idx').on(t.inquiryId),
    index('bookings_main_idx').on(t.mainBookingId).where(sql`${t.mainBookingId} is not null`),
    check('bookings_extra_host', sql`${t.mainBookingId} is null or (${t.mainBookingId} <> ${t.id} and ${t.coachingClientId} is null and ${t.priceCents} is null and ${t.paymentStatus} = 'not_required')`),
    index('bookings_session_idx').on(t.sessionId).where(sql`${t.sessionId} is not null`),
    check('bookings_session', sql`${t.places} is null or (${t.places} between 2 and 50 and ${t.sessionId} is null and ${t.mainBookingId} is null and ${t.coachingClientId} is null and ${t.guestEmail} is null and ${t.priceCents} is null and ${t.paymentStatus} = 'not_required')`),
    check('bookings_place', sql`${t.sessionId} is null or (${t.sessionId} <> ${t.id} and ${t.mainBookingId} is null and ${t.coachingClientId} is null)`),
    check('bookings_stripe_fee', sql`${t.stripeFeeCents} is null or ${t.stripeFeeCents} >= 0`),
    foreignKey({ columns: [t.businessId, t.coachingClientId, t.creditPeriodId], foreignColumns: [clientCreditPeriods.businessId, clientCreditPeriods.clientId, clientCreditPeriods.id], name: 'bookings_credit_period_fk' }).onDelete('restrict'),
    uniqueIndex('bookings_checkout_session_key').on(t.stripeCheckoutSessionId),
    check('bookings_status', sql`${t.status} in ('requested', 'pending_payment', 'confirmed', 'cancelled', 'expired')`),
    check('bookings_request', sql`${t.status} <> 'requested' or (${t.needsApproval} and ${t.holdExpiresAt} is not null and ${t.places} is null and ${t.sessionId} is null and ${t.coachingClientId} is null)`),
    index('bookings_client_link_idx').on(t.clientLinkId).where(sql`${t.clientLinkId} is not null`),
    index('bookings_discount_code_idx').on(t.discountCodeId).where(sql`${t.discountCodeId} is not null`),
    check('bookings_discount', sql`${t.discountCents} is null or ${t.discountCents} > 0`),
    index('bookings_added_by_idx').on(t.addedBy).where(sql`${t.addedBy} is not null`),
    index('bookings_lapsed_requests_idx').on(t.holdExpiresAt).where(sql`${t.status} = 'expired' and ${t.needsApproval} and ${t.lapseToldAt} is null and ${t.mainBookingId} is null`),
    check('bookings_payment_status', sql`${t.paymentStatus} in ('not_required', 'pending', 'paid', 'refunded', 'refund_failed')`),
    check('bookings_cancellation_note', sql`${t.cancellationNote} is null or (${t.status} = 'cancelled' and char_length(${t.cancellationNote}) between 1 and 500)`),
    check('bookings_guest_invite', sql`${t.guestInvite} is null or ${t.guestInvite} in ('google', 'file')`),
    check('bookings_cancelled_by', sql`${t.cancelledBy} is null or ${t.cancelledBy} in ('guest', 'business')`),
    check('bookings_no_show', sql`${t.noShowAt} is null or (${t.places} is null and ${t.mainBookingId} is null)`),
    index('bookings_no_show_idx').on(t.noShowAt).where(sql`${t.noShowAt} is not null`),
    check('bookings_answers_array', sql`jsonb_typeof(${t.answers}) = 'array'`),
    index('bookings_business_starts_idx').on(t.businessId, t.startsAt),
    index('bookings_host_starts_idx').on(t.hostMembershipId, t.startsAt),
    index('bookings_host_user_starts_idx').on(t.hostUserId, t.startsAt),
    index('bookings_page_idx').on(t.bookingPageId),
    // Everything one guest has booked (D-169).
    index('bookings_guest_idx').on(t.businessId, sql`lower(${t.guestEmail})`).where(sql`${t.guestEmail} is not null`),
    index('bookings_confirmed_starts_idx').on(t.startsAt).where(sql`${t.status} = 'confirmed'`),
    index('bookings_zoom_retry_idx').on(t.zoomRetryAt).where(sql`${t.zoomRetryAt} is not null`),
    index('bookings_calendar_retry_idx').on(t.calendarRetryAt).where(sql`${t.calendarRetryAt} is not null`),
    index('bookings_coaching_client_idx').on(t.businessId, t.coachingClientId, t.creditPeriodId, t.startsAt).where(sql`${t.coachingClientId} is not null`),
    index('bookings_coaching_series_idx').on(t.coachingSeriesId).where(sql`${t.coachingSeriesId} is not null`),
    index('bookings_unpaid_coaching_starts_idx').on(t.startsAt).where(sql`${t.coachingClientId} is not null and ${t.creditCoveredAt} is null and ${t.status} = 'confirmed'`),
    check('bookings_order', sql`${t.endsAt} > ${t.startsAt}`),
    check('bookings_guest_name_length', sql`char_length(${t.guestName}) between 1 and 120`),
    check('bookings_guest_email_length', sql`(${t.guestEmail} is null and (${t.coachingClientId} is not null or ${t.places} is not null or ${t.mainBookingId} is not null)) or (${t.guestEmail} is not null and char_length(${t.guestEmail}) between 3 and 254)`),
    check('bookings_guest_phone_length', sql`char_length(${t.guestPhone}) between 7 and 40`),
    check('bookings_guest_notes_length', sql`char_length(${t.guestNotes}) <= 2000`),
    check('bookings_other_guests_limit', sql`cardinality(${t.otherGuests}) <= 10`),
    check('bookings_coaching_series', sql`${t.coachingSeriesId} is null or ${t.coachingClientId} is not null`),
    check('bookings_coaching_terms', sql`
      (${t.coachingClientId} is null and ${t.creditPeriodId} is null and ${t.creditUnits} is null
       and ${t.creditNoticeHours} is null and ${t.creditLateCancellation} is null
       and ${t.creditCancellationOutcome} is null and ${t.attendedAt} is null)
      or (${t.coachingClientId} is not null and ${t.creditPeriodId} is not null and ${t.bookingPageId} is null
       and ${t.paymentStatus} = 'not_required' and ${t.priceCents} is null
       and ${t.creditUnits} is not null and ${t.creditUnits} between 1 and 100000
       and ${t.creditNoticeHours} is not null and ${t.creditNoticeHours} between 0 and 720
       and ${t.creditLateCancellation} is not null and ${t.creditLateCancellation} in ('preserve', 'forfeit')
       and ((${t.status} = 'confirmed' and ${t.creditCancellationOutcome} is null)
         or (${t.status} = 'cancelled' and ${t.attendedAt} is null and ${t.creditCancellationOutcome} is not null
           and ${t.creditCancellationOutcome} in ('released', 'forfeited'))))`),
  ],
)

/** Meeting details held by the server until this session has paid coverage. */
export const coachingReservationLocations = pgTable('coaching_reservation_locations', {
  bookingId: uuid('booking_id').primaryKey().references(() => bookings.id, { onDelete: 'cascade' }),
  detail: text('detail').notNull(),
})

export const CALENDAR_PROVIDERS = ['google', 'microsoft'] as const
export type CalendarProvider = (typeof CALENDAR_PROVIDERS)[number]

/**
 * A calendar account someone has connected, which every business they work with uses (D-057). They can have several (D-177),
 * and are busy when any of the calendars they chose says so. Server only.
 */
export const calendarAccounts = pgTable('calendar_accounts', {
  /** Always the same for one person and account, so connecting it again picks up the bookings that are on it. */
  id: uuid('id').primaryKey().generatedAlwaysAs(sql`md5(user_id::text || ':' || provider || ':' || account_id)::uuid`),
  userId: uuid('user_id').notNull().references(() => authUsers.id, { onDelete: 'cascade' }),
  provider: text('provider').$type<CalendarProvider>().notNull(),
  /** The account's own ID over there, which stays the same if its address changes. */
  accountId: text('account_id').notNull(),
  email: text('email').notNull(),
  scopes: text('scopes').array().notNull().default(sql`'{}'::text[]`),
  /** The calendars whose busy times block bookings. */
  busyCalendarIds: text('busy_calendar_ids').array().notNull().default(sql`'{}'::text[]`),
  /** Where bookings go, on the one account that has this (each business can choose another: membership_availability). */
  destinationCalendarId: text('destination_calendar_id'),
  status: text('status').$type<'active' | 'needs_reconnect'>().notNull().default('active'),
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('calendar_accounts_user_idx').on(t.userId),
  uniqueIndex('calendar_accounts_one_destination').on(t.userId).where(sql`${t.destinationCalendarId} is not null`),
  check('calendar_accounts_provider', sql`${t.provider} in ('google', 'microsoft')`),
  check('calendar_accounts_status', sql`${t.status} in ('active', 'needs_reconnect')`),
])

/** The encrypted refresh token for a calendar account. No API access at all; only the server reads it. */
export const calendarAccountTokens = pgTable('calendar_account_tokens', {
  calendarAccountId: uuid('calendar_account_id').primaryKey().references(() => calendarAccounts.id, { onDelete: 'cascade' }),
  refreshTokenCiphertext: text('refresh_token_ciphertext').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * Before people could have several accounts (D-177): one Google Calendar each. Everything here was copied to
 * `calendar_accounts`. Nothing reads it now, and disconnecting an account clears it from here too.
 */
export const googleCalendarConnections = pgTable(
  'google_calendar_connections',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    googleEmail: text('google_email').notNull(),
    googleSub: text('google_sub').notNull(),
    scopes: text('scopes').array().notNull(),
    // Calendars whose busy times block bookings, and the (owned) calendar bookings go to by default
    // (each business can choose another: membership_availability.destination_calendar_id).
    busyCalendarIds: text('busy_calendar_ids').array().notNull().default(sql`'{}'::text[]`),
    destinationCalendarId: text('destination_calendar_id'),
    status: text('status').notNull().default('active'),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('google_calendar_connections_status', sql`${t.status} in ('active', 'needs_reconnect')`),
  ],
)

/** From before D-177, like the connections above. */
export const googleCalendarTokens = pgTable('google_calendar_tokens', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => googleCalendarConnections.userId, { onDelete: 'cascade' }),
  refreshTokenCiphertext: text('refresh_token_ciphertext').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** A person's own Zoom account, used to create a meeting for each booking on Zoom pages (D-038). Like
 *  the Google connection it belongs to the person and serves every business they work with. Written only
 *  by the server; people can read their own. */
export const zoomConnections = pgTable(
  'zoom_connections',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    zoomUserId: text('zoom_user_id').notNull(),
    zoomEmail: text('zoom_email').notNull(),
    status: text('status').notNull().default('active'),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('zoom_connections_status', sql`${t.status} in ('active', 'needs_reconnect')`), index('zoom_connections_zoom_user_idx').on(t.zoomUserId)],
)

/** Zoom tokens, encrypted. Zoom replaces the refresh token every time it's used, so both are stored and
 *  refreshed under a row lock. No API access at all. */
export const zoomTokens = pgTable('zoom_tokens', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => zoomConnections.userId, { onDelete: 'cascade' }),
  refreshTokenCiphertext: text('refresh_token_ciphertext').notNull(),
  accessTokenCiphertext: text('access_token_ciphertext'),
  accessExpiresAt: timestamp('access_expires_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** A business's connected Stripe account (D-055: Standard account, direct charges). Written only by the
 *  server (Connect onboarding and Stripe webhooks); owners and administrators can read it. */
export const stripeAccounts = pgTable(
  'stripe_accounts',
  {
    businessId: uuid('business_id')
      .primaryKey()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    stripeAccountId: text('stripe_account_id').notNull(),
    livemode: boolean('livemode').notNull(),
    detailsSubmitted: boolean('details_submitted').notNull().default(false),
    chargesEnabled: boolean('charges_enabled').notNull().default(false),
    payoutsEnabled: boolean('payouts_enabled').notNull().default(false),
    // Stripe's requirements.disabled_reason, plus how many requirements are currently due.
    disabledReason: text('disabled_reason'),
    requirementsDue: integer('requirements_due').notNull().default(0),
    // Set when the business disconnects schedulefa.st from its Stripe account.
    disconnectedAt: timestamp('disconnected_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('stripe_accounts_stripe_account_id_key').on(t.stripeAccountId)],
)

/** Every Stripe event we have accepted, so each one is processed exactly once even if Stripe sends it twice. */
export const stripeEvents = pgTable('stripe_events', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  account: text('account'),
  livemode: boolean('livemode').notNull(),
  stripeCreatedAt: timestamp('stripe_created_at', { withTimezone: true }).notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * People who can do more with one event type than their role lets them (D-155). Whoever sets up a shared one can change it.
 * Its host, group administrators, administrators and the owner don't need a row here.
 */
export const bookingPageAccess = pgTable('booking_page_access', {
  bookingPageId: uuid('booking_page_id').notNull(),
  membershipId: uuid('membership_id').notNull(),
  businessId: uuid('business_id').notNull(),
  canEdit: boolean('can_edit').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.bookingPageId, t.membershipId] }),
  foreignKey({ columns: [t.bookingPageId, t.businessId], foreignColumns: [bookingPages.id, bookingPages.businessId], name: 'booking_page_access_page_fk' }).onDelete('cascade'),
  foreignKey({ columns: [t.membershipId, t.businessId], foreignColumns: [memberships.id, memberships.businessId], name: 'booking_page_access_membership_fk' }).onDelete('cascade'),
  index('booking_page_access_membership_idx').on(t.membershipId),
  index('booking_page_access_business_idx').on(t.businessId),
])

/**
 * D-061: the people who host an event type with no single host, and what each has of their own there (D-150). Bookings go to
 * one of them, or on an event type they host together, to everyone without a `pool` and one person from each pool.
 */
export const bookingPageHosts = pgTable(
  'booking_page_hosts',
  {
    bookingPageId: uuid('booking_page_id')
      .notNull()
      .references(() => bookingPages.id, { onDelete: 'cascade' }),
    membershipId: uuid('membership_id')
      .notNull()
      .references(() => memberships.id, { onDelete: 'cascade' }),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    /** Where several people host together: the people they take turns with. Null means they're always there. */
    pool: smallint('pool'),
    /** 1 is asked before the others, and -1 after them. */
    priority: smallint('priority').notNull().default(0),
    /** When they take this event type, in their own time zone. Null uses its hours, or their usual ones. */
    hours: jsonb('hours').$type<WeeklyWindow[]>(),
    /** Where they meet guests, when it isn't where everyone else does. */
    locationType: locationType('location_type'),
    locationDetail: text('location_detail'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.bookingPageId, t.membershipId] }),
    index('booking_page_hosts_membership_idx').on(t.membershipId),
    index('booking_page_hosts_business_idx').on(t.businessId),
    check('booking_page_hosts_pool', sql`${t.pool} between 1 and 3`),
    check('booking_page_hosts_priority', sql`${t.priority} between -1 and 1`),
    check('booking_page_hosts_hours_array', sql`${t.hours} is null or jsonb_typeof(${t.hours}) = 'array'`),
    check('booking_page_hosts_place', sql`${t.locationType} is not null or ${t.locationDetail} is null`),
    check('booking_page_hosts_place_length', sql`char_length(${t.locationDetail}) <= 500`),
  ],
)

/**
 * How often something has happened recently, for limits on public forms (D-079). Server only. `key` names
 * the limit and a scrambled form of who it's about, so no address or email is kept here. Rows are deleted
 * soon after `resets_at`.
 */
export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  hits: integer('hits').notNull(),
  resetsAt: timestamp('resets_at', { withTimezone: true }).notNull(),
})

/**
 * Visits to booking pages (D-146): one row for each person, page and day. Server only. `visitor` is a random number that
 * stays the same for that person's visits to one account on one day, and says nothing about them. The two keys are how we
 * know it's them again: scrambled forms of their internet address and browser, wiped after a day (see clearVisitKeys).
 */
export const pageVisits = pgTable(
  'page_visits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    bookingPageId: uuid('booking_page_id').references(() => bookingPages.id, { onDelete: 'set null' }),
    /** The page that lists every event type. Not simply "no event type", because that's also what a deleted one leaves. */
    onIndex: boolean('on_index').notNull(),
    /** Set on a visit to a group's own page (D-152), which lists event types like the one above. */
    groupId: uuid('group_id').references(() => teamGroups.id, { onDelete: 'set null' }),
    visitor: uuid('visitor').notNull(),
    visitorKey: text('visitor_key'),
    visitKey: text('visit_key'),
    /** The website or campaign they came from, like "Instagram". Null when we can't tell. */
    source: text('source'),
    choseTime: boolean('chose_time').notNull().default(false),
    /** What they booked. It may not have gone through yet, or ever: see analyticsFor. */
    bookingId: uuid('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('page_visits_visit_key').on(t.visitKey),
    index('page_visits_business_created_idx').on(t.businessId, t.createdAt),
    index('page_visits_page_idx').on(t.bookingPageId),
    index('page_visits_group_idx').on(t.groupId).where(sql`${t.groupId} is not null`),
    index('page_visits_booking_idx').on(t.bookingId).where(sql`${t.bookingId} is not null`),
    // Small, and all that finding the oldest visits needs.
    index('page_visits_created_idx').using('brin', t.createdAt),
    index('page_visits_keys_idx').on(t.createdAt).where(sql`${t.visitKey} is not null`),
    check('page_visits_source_length', sql`char_length(${t.source}) between 1 and 60`),
    check('page_visits_index', sql`not ${t.onIndex} or ${t.bookingPageId} is null`),
  ],
)

/**
 * People who opened our own home or sign-up page while signed out (D-147): one row for each person and day, counted the
 * same way as `page_visits`. Server only. `visitor_key` is wiped after a day.
 */
export const siteVisits = pgTable(
  'site_visits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    visitorKey: text('visitor_key'),
    source: text('source'),
    openedSignUp: boolean('opened_sign_up').notNull().default(false),
    /** The account they made that day. Null when they didn't, or when we couldn't tell it was them. */
    userId: uuid('user_id').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('site_visits_visitor_key').on(t.visitorKey),
    index('site_visits_created_idx').on(t.createdAt),
    index('site_visits_user_idx').on(t.userId).where(sql`${t.userId} is not null`),
    index('site_visits_keys_idx').on(t.createdAt).where(sql`${t.visitorKey} is not null`),
    check('site_visits_source_length', sql`char_length(${t.source}) between 1 and 60`),
  ],
)

/**
 * Emails about bookings that couldn't be sent, waiting for the 15-minute job to try again (D-123). Server only.
 * `key` is the email's own key at Resend, so one that did get through isn't sent twice. `booking_state` is how the
 * booking was when it was written (see bookingState): once that has changed, the email is out of date.
 */
export const unsentEmails = pgTable(
  'unsent_emails',
  {
    key: text('key').primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    bookingState: text('booking_state').notNull(),
    recipient: text('recipient').notNull(),
    replyTo: text('reply_to'),
    message: jsonb('message').$type<EmailMessage>().notNull(),
    nextTryAt: timestamp('next_try_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('unsent_emails_next_try_idx').on(t.nextTryAt), index('unsent_emails_booking_idx').on(t.bookingId), index('unsent_emails_business_idx').on(t.businessId)],
)

/** Which of an event type's own emails (D-158) a booking has had, so none goes twice. `key` is the email's id. Server only. */
export const bookingEmails = pgTable('booking_emails', {
  bookingId: uuid('booking_id').notNull().references(() => bookings.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.bookingId, t.key] })])

/** Guests who don't want a business's emails after their meetings (D-158). Server only. */
export const emailStops = pgTable('email_stops', {
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  /** In lower case. */
  email: text('email').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.businessId, t.email] }), check('email_stops_email', sql`${t.email} = lower(${t.email})`)])

/** Sales enquiries from the public contact form (D-067), e.g. the Corporate plan. Server-only: no API access. */
export const contactRequests = pgTable(
  'contact_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    organization: text('organization').notNull(),
    teamSize: text('team_size').notNull(),
    message: text('message'),
    plan: text('plan'),
    emailed: boolean('emailed').notNull().default(false),
    /** When we marked it as answered (D-147). */
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('contact_requests_email_created_idx').on(t.email, t.createdAt),
    check('contact_requests_lengths', sql`char_length(${t.name}) <= 120 and char_length(${t.email}) <= 254 and char_length(${t.organization}) <= 160 and char_length(coalesce(${t.message}, '')) <= 4000`),
  ],
)

// ── Team dashboard (D-074) ───────────────────────────────────────────────────────────────────────────

export const PAY_METHODS = ['hourly', 'per_session', 'percent', 'salary'] as const
export type PayMethod = (typeof PAY_METHODS)[number]
/** Per-session pay for one session format, matched on the format's name (a coaching booking's title). */
export interface PayFormatOverride {
  formatName: string
  amountCents: number
}

/**
 * How a coach is paid (D-074), owner-only. One row per change: the latest `effective_from` on or before
 * a session's date applies, so a new rate never rewrites past months.
 */
export const coachPayRates = pgTable('coach_pay_rates', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  membershipId: uuid('membership_id').notNull().references(() => memberships.id, { onDelete: 'cascade' }),
  effectiveFrom: date('effective_from').notNull(),
  method: text('method').$type<PayMethod>().notNull(),
  /** hourly: per hour. per_session: per session. salary: per month. */
  amountCents: integer('amount_cents'),
  /** percent: share of the session's delivered revenue, in basis points. */
  percentBps: integer('percent_bps'),
  formatOverrides: jsonb('format_overrides').$type<PayFormatOverride[]>().notNull().default([]),
  /** Whether a late family cancellation that forfeits the credit still pays the coach. */
  payForfeited: boolean('pay_forfeited').notNull().default(true),
  createdBy: uuid('created_by').references(() => authUsers.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('coach_pay_rates_member_from_key').on(t.businessId, t.membershipId, t.effectiveFrom),
  index('coach_pay_rates_membership_idx').on(t.membershipId),
  index('coach_pay_rates_created_by_idx').on(t.createdBy),
  check('coach_pay_rates_method', sql`${t.method} in ('hourly', 'per_session', 'percent', 'salary')`),
  check('coach_pay_rates_amounts', sql`
    (${t.method} = 'percent' and ${t.percentBps} is not null and ${t.percentBps} between 0 and 10000 and ${t.amountCents} is null)
    or (${t.method} <> 'percent' and ${t.amountCents} is not null and ${t.amountCents} between 0 and 100000000 and ${t.percentBps} is null)`),
  check('coach_pay_rates_overrides', sql`jsonb_typeof(${t.formatOverrides}) = 'array'
    and (${t.method} = 'per_session' or jsonb_array_length(${t.formatOverrides}) = 0)`),
])

// ── Routing forms (D-165) ────────────────────────────────────────────────────────────────────────────

/** One thing to check about a guest's answer. `any` and `none` are about choices, the rest about what they typed. */
export interface RouteCondition {
  question: string
  test: 'any' | 'none' | 'has' | 'lacks' | 'is'
  values: string[]
}

/** Where a guest goes once they've answered. `hostId` is who they meet, on an event type people take in turn. */
export type Destination =
  | { kind: 'page'; pageId: string; hostId?: string }
  | { kind: 'message'; text: string }
  | { kind: 'url'; url: string }

export interface RouteRule {
  id: string
  match: 'all' | 'any'
  conditions: RouteCondition[]
  to: Destination
}

/** A few questions that send each guest to the right place (D-165). It has a link of its own, next to event types and groups. */
export const routingForms = pgTable('routing_forms', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  intro: text('intro'),
  /** Asks for their name and email too, so they don't type them again to book. */
  askContact: boolean('ask_contact').notNull().default(true),
  questions: jsonb('questions').$type<BookingQuestion[]>().notNull(),
  /** The first one that fits decides. */
  rules: jsonb('rules').$type<RouteRule[]>().notNull().default([]),
  /** For everyone else. */
  fallback: jsonb('fallback').$type<Destination>().notNull(),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('routing_forms_business_slug_key').on(t.businessId, t.slug),
  index('routing_forms_created_by_idx').on(t.createdBy),
  check('routing_forms_name_length', sql`char_length(${t.name}) between 2 and 100`),
  check('routing_forms_slug_format', sql`${t.slug} ~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$'`),
  check('routing_forms_intro_length', sql`char_length(${t.intro}) <= 1000`),
  check('routing_forms_json', sql`jsonb_typeof(${t.questions}) = 'array' and jsonb_typeof(${t.rules}) = 'array' and jsonb_typeof(${t.fallback}) = 'object'`),
])

/** A form's earlier links, which go to its link today (D-099). */
export const oldFormLinks = pgTable('old_form_links', {
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull(),
  formId: uuid('form_id').notNull().references(() => routingForms.id, { onDelete: 'cascade' }),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.businessId, t.slug] }), index('old_form_links_form_idx').on(t.formId)])

/**
 * What a team writes down about a guest (D-169), who never sees it. Contacts have no table of their own: they're the
 * people who have booked, told apart by email address, so there's nothing to keep in step with their bookings.
 */
export const contactNotes = pgTable('contact_notes', {
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  guestEmail: text('guest_email').notNull(),
  note: text('note').notNull(),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.businessId, t.guestEmail] }),
  index('contact_notes_updated_by_idx').on(t.updatedBy),
  check('contact_notes_email', sql`${t.guestEmail} = lower(${t.guestEmail})`),
  check('contact_notes_note', sql`char_length(${t.note}) between 1 and 5000`),
])

/**
 * Someone who began answering a form (D-166), counted like a visit to a booking page (D-146): once a day, with a scrambled
 * key that's wiped after that day, so only the count is left.
 */
export const routingStarts = pgTable('routing_starts', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  formId: uuid('form_id').notNull().references(() => routingForms.id, { onDelete: 'cascade' }),
  visitKey: text('visit_key'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('routing_starts_visit_key').on(t.visitKey),
  index('routing_starts_form_idx').on(t.formId, t.createdAt),
  index('routing_starts_business_idx').on(t.businessId),
  index('routing_starts_keys_idx').on(t.createdAt).where(sql`${t.visitKey} is not null`),
])

/** What one guest answered, where that sent them, and what they booked. */
export const routingResponses = pgTable('routing_responses', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  formId: uuid('form_id').notNull().references(() => routingForms.id, { onDelete: 'cascade' }),
  /** Whose start this finished (D-166). Null for the team's own people, who aren't counted. */
  startId: uuid('start_id').references(() => routingStarts.id, { onDelete: 'set null' }),
  guestName: text('guest_name'),
  guestEmail: text('guest_email'),
  answers: jsonb('answers').$type<BookingAnswer[]>().notNull(),
  /** Which rule decided. Null when none did. */
  ruleId: text('rule_id'),
  kind: text('kind').$type<Destination['kind']>().notNull(),
  bookingPageId: uuid('booking_page_id').references(() => bookingPages.id, { onDelete: 'set null' }),
  hostMembershipId: uuid('host_membership_id').references(() => memberships.id, { onDelete: 'set null' }),
  bookingId: uuid('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('routing_responses_form_idx').on(t.formId, t.createdAt),
  index('routing_responses_business_idx').on(t.businessId),
  index('routing_responses_page_idx').on(t.bookingPageId),
  index('routing_responses_host_idx').on(t.hostMembershipId),
  index('routing_responses_booking_idx').on(t.bookingId),
  index('routing_responses_start_idx').on(t.startId),
  check('routing_responses_kind', sql`${t.kind} in ('page', 'message', 'url')`),
  check('routing_responses_answers_array', sql`jsonb_typeof(${t.answers}) = 'array'`),
])

/** A business's public inquiry form (D-074). Owners and administrators edit it. */
export const intakeSettings = pgTable('intake_settings', {
  businessId: uuid('business_id').primaryKey().references(() => businesses.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
  intro: text('intro'),
  questions: jsonb('questions').$type<BookingQuestion[]>().notNull().default([]),
  /** Who gets new-inquiry emails. Null = every owner and administrator. */
  notifyMembershipIds: uuid('notify_membership_ids').array(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('intake_settings_intro', sql`char_length(${t.intro}) <= 1000`),
  check('intake_settings_questions_array', sql`jsonb_typeof(${t.questions}) = 'array'`),
  check('intake_settings_notify', sql`${t.notifyMembershipIds} is null or (cardinality(${t.notifyMembershipIds}) between 1 and 50 and array_position(${t.notifyMembershipIds}, null) is null)`),
])

export const INQUIRY_STAGES = ['new', 'matching', 'first_call', 'offer', 'enrolled', 'lost'] as const
export type InquiryStage = (typeof INQUIRY_STAGES)[number]

/**
 * A family asking about coaching (D-074), from the public form or added by staff. It moves through
 * fixed stages; enrolling creates the client and links it here so the history carries over.
 */
export const inquiries = pgTable('inquiries', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  stage: text('stage').$type<InquiryStage>().notNull().default('new'),
  contactName: text('contact_name').notNull(),
  contactEmail: text('contact_email').notNull(),
  contactPhone: text('contact_phone'),
  /** How the contact relates to the student, e.g. Parent. "Self" for an adult student. */
  relationship: text('relationship'),
  studentName: text('student_name').notNull(),
  studentGrade: text('student_grade'),
  subjects: text('subjects').array().notNull().default(sql`'{}'::text[]`),
  goals: text('goals'),
  availabilityNotes: text('availability_notes'),
  timezone: text('timezone'),
  answers: jsonb('answers').$type<BookingAnswer[]>().notNull().default([]),
  source: text('source').$type<'form' | 'staff'>().notNull(),
  /** The staff member responsible for moving this along. */
  ownerMembershipId: uuid('owner_membership_id').references(() => memberships.id, { onDelete: 'set null' }),
  /** The coach proposed for this family; they take the first call. */
  coachMembershipId: uuid('coach_membership_id').references(() => memberships.id, { onDelete: 'set null' }),
  firstCallBookingId: uuid('first_call_booking_id').references(() => bookings.id, { onDelete: 'set null' }),
  clientId: uuid('client_id'),
  lostReason: text('lost_reason'),
  nextAction: text('next_action'),
  nextActionDue: date('next_action_due'),
  stageChangedAt: timestamp('stage_changed_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.businessId, t.clientId], foreignColumns: [coachingClients.businessId, coachingClients.id], name: 'inquiries_client_fk' }),
  uniqueIndex('inquiries_business_id_key').on(t.businessId, t.id),
  // An inquiry becomes one client, once.
  uniqueIndex('inquiries_client_key').on(t.clientId).where(sql`${t.clientId} is not null`),
  index('inquiries_stage_idx').on(t.businessId, t.stage, t.stageChangedAt),
  index('inquiries_client_idx').on(t.businessId, t.clientId),
  index('inquiries_coach_idx').on(t.coachMembershipId),
  index('inquiries_owner_idx').on(t.ownerMembershipId),
  index('inquiries_first_call_idx').on(t.firstCallBookingId),
  index('inquiries_email_idx').on(t.businessId, t.contactEmail, t.createdAt),
  check('inquiries_stage', sql`${t.stage} in ('new', 'matching', 'first_call', 'offer', 'enrolled', 'lost')`),
  check('inquiries_source', sql`${t.source} in ('form', 'staff')`),
  check('inquiries_enrolled_client', sql`(${t.stage} = 'enrolled') = (${t.clientId} is not null)`),
  check('inquiries_lost_reason', sql`${t.stage} <> 'lost' or ${t.lostReason} is not null`),
  check('inquiries_contact', sql`char_length(btrim(${t.contactName})) between 1 and 120
    and ${t.contactEmail} = lower(${t.contactEmail}) and char_length(${t.contactEmail}) between 3 and 254
    and char_length(${t.contactPhone}) <= 40 and char_length(${t.relationship}) <= 80`),
  check('inquiries_student', sql`char_length(btrim(${t.studentName})) between 2 and 100 and char_length(${t.studentGrade}) <= 40`),
  check('inquiries_subjects', sql`cardinality(${t.subjects}) <= 20 and array_position(${t.subjects}, null) is null`),
  check('inquiries_lengths', sql`char_length(${t.goals}) <= 2000 and char_length(${t.availabilityNotes}) <= 1000
    and char_length(${t.timezone}) <= 64 and char_length(${t.lostReason}) <= 300 and char_length(${t.nextAction}) <= 200`),
  check('inquiries_answers_array', sql`jsonb_typeof(${t.answers}) = 'array'`),
])

export const INQUIRY_EVENT_KINDS = ['created', 'stage', 'assigned', 'note', 'first_call_booked', 'first_call_outcome', 'converted'] as const
export type InquiryEventKind = (typeof INQUIRY_EVENT_KINDS)[number]

/** An inquiry's timeline. Append-only; stage and assignment changes are logged by a database trigger. */
export const inquiryEvents = pgTable('inquiry_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  businessId: uuid('business_id').notNull(),
  inquiryId: uuid('inquiry_id').notNull(),
  /** Null for the public form. */
  actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
  kind: text('kind').$type<InquiryEventKind>().notNull(),
  data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.businessId, t.inquiryId], foreignColumns: [inquiries.businessId, inquiries.id], name: 'inquiry_events_inquiry_fk' }).onDelete('cascade'),
  index('inquiry_events_inquiry_idx').on(t.businessId, t.inquiryId, t.createdAt),
  index('inquiry_events_actor_idx').on(t.actorId),
  check('inquiry_events_kind', sql`${t.kind} in ('created', 'stage', 'assigned', 'note', 'first_call_booked', 'first_call_outcome', 'converted')`),
  check('inquiry_events_data', sql`jsonb_typeof(${t.data}) = 'object' and char_length(${t.data}::text) <= 8000`),
])

export type Business = typeof businesses.$inferSelect
export type Membership = typeof memberships.$inferSelect
export type Invitation = typeof invitations.$inferSelect
export type Profile = typeof profiles.$inferSelect
export type StripeAccountRow = typeof stripeAccounts.$inferSelect
export type AvailabilitySchedule = typeof availabilitySchedules.$inferSelect
export type TimeOff = typeof availabilityTimeOff.$inferSelect
export type MembershipAvailability = typeof membershipAvailability.$inferSelect
export type MemberRole = (typeof memberRole.enumValues)[number]
export type BookingPage = typeof bookingPages.$inferSelect
export type TeamGroup = typeof teamGroups.$inferSelect
export type Booking = typeof bookings.$inferSelect
export type CoachPayRate = typeof coachPayRates.$inferSelect
export type IntakeSettings = typeof intakeSettings.$inferSelect
export type Inquiry = typeof inquiries.$inferSelect
export type InquiryEvent = typeof inquiryEvents.$inferSelect
export type ClientPaymentRequest = typeof clientPaymentRequests.$inferSelect
