# SkyLara Readiness Calendar Prisma Schema Draft

## Purpose
This draft defines the first-pass Prisma data model for SkyLara Readiness Calendar.

It is intentionally split to support phased implementation and safe migrations.

---

## Core enums

```prisma
enum BookingTypeCategory {
  COACHING
  CAMP
  CANOPY
  FLOCKING
  TUNNEL
  STUDENT
  CUSTOM
}

enum SessionUnitType {
  FULL_DAY
  HALF_DAY
  JUMP_BLOCK
  HOURLY
  SESSION
  CUSTOM
}

enum FirstJumpMode {
  FIRST_LOAD
  SECOND_LOAD
  CUSTOM_LOAD
  CUSTOM_TIME
}

enum DayStartMode {
  DROPZONE_DEFAULT
  SEASON_PROFILE
  EVENT_OVERRIDE
  WEATHER_OVERRIDE
  STUDENT_OVERRIDE
}

enum BookingStatus {
  DRAFT
  RESERVED
  DEPOSIT_PAID
  CONFIRMED
  CHECKED_IN
  IN_PROGRESS
  COMPLETED
  CANCELLED
  REFUNDED
  NO_SHOW
}

enum ConfirmationStatus {
  UNCONFIRMED
  REMINDER_SENT
  CONFIRMED_BY_USER
  DECLINED
  NEEDS_FOLLOWUP
}

enum ReadinessStatus {
  READY
  WARNING
  BLOCKED
  AWAITING_PAYMENT
  AWAITING_TICKETS
  AWAITING_DOCUMENTS
  AWAITING_ARRIVAL_CONFIRMATION
  AWAITING_GEAR
  WEATHER_HOLD
}

enum PaymentStatus {
  UNPAID
  DEPOSIT_ONLY
  PARTIALLY_PAID
  PAID
  WAIVED
}

enum TicketStatus {
  SUFFICIENT
  LOW_BALANCE
  INSUFFICIENT
  EXEMPT
  MANUAL_REVIEW
}

enum PackerMode {
  SELF_PACK
  NEEDS_PACKER
  UNDECIDED
}

enum ChannelType {
  EMAIL
  SMS
  WHATSAPP
  PUSH
}

enum DeliveryStatus {
  QUEUED
  SCHEDULED
  SENT
  DELIVERED
  FAILED
  CANCELLED
}
```

---

## Suggested model draft

```prisma
model BookingType {
  id                              String               @id @default(cuid())
  dropzoneId                      String
  code                            String
  name                            String
  category                        BookingTypeCategory
  ratioLabel                      String
  minParticipants                 Int                  @default(1)
  maxParticipants                 Int                  @default(1)
  sessionUnitType                 SessionUnitType
  defaultDurationMinutes          Int?
  isCamp                          Boolean              @default(false)
  requiresCoachAssignment         Boolean              @default(true)
  requiresTickets                 Boolean              @default(false)
  supportsPackerSelection         Boolean              @default(false)
  supportsRentalRig               Boolean              @default(false)
  supportsBackToBackPreference    Boolean              @default(false)
  defaultStartOfDayHour           Int?
  defaultStartOfDayMinute         Int?
  defaultArrivalLeadMinutes       Int?                 @default(30)
  defaultFirstJumpMode            FirstJumpMode?
  defaultFirstJumpLoadNumber      Int?
  defaultPolicyProfileId          String?
  defaultReminderProfileId        String?
  active                          Boolean              @default(true)
  metadataJson                    Json?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  dropzone                        Dropzone             @relation(fields: [dropzoneId], references: [id])
  camps                           Camp[]
  bookings                        Booking[]

  @@unique([dropzoneId, code])
  @@index([dropzoneId, active])
  @@index([dropzoneId, category])
}

model Camp {
  id                              String               @id @default(cuid())
  dropzoneId                      String
  bookingTypeId                   String
  title                           String
  subtitle                        String?
  description                     String?
  coachLeadId                     String?
  startDate                       DateTime
  endDate                         DateTime
  published                       Boolean              @default(false)
  capacity                        Int?
  waitlistEnabled                 Boolean              @default(true)
  policyProfileId                 String?
  reminderProfileId               String?
  pricingProfileId                String?
  firstJumpMode                   FirstJumpMode?
  firstJumpLoadNumber             Int?
  customArrivalTime               DateTime?
  dayStartMode                    DayStartMode?
  notes                           String?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  dropzone                        Dropzone             @relation(fields: [dropzoneId], references: [id])
  bookingType                     BookingType          @relation(fields: [bookingTypeId], references: [id])
  coachLead                       User?                @relation("CampCoachLead", fields: [coachLeadId], references: [id])
  days                            CampDay[]
  bookings                        Booking[]
  teams                           Team[]

  @@index([dropzoneId, startDate])
  @@index([coachLeadId, startDate])
  @@index([published, startDate])
}

model CampDay {
  id                              String               @id @default(cuid())
  campId                          String
  date                            DateTime
  operationalStartHour            Int
  operationalStartMinute          Int                  @default(0)
  arrivalLeadMinutes              Int                  @default(30)
  expectedFirstLoadNumber         Int?
  expectedBriefingAt              DateTime?
  expectedEndAt                   DateTime?
  weatherOverrideJson             Json?
  seasonProfileId                 String?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  camp                            Camp                 @relation(fields: [campId], references: [id], onDelete: Cascade)

  @@unique([campId, date])
}

model Booking {
  id                              String               @id @default(cuid())
  dropzoneId                      String
  bookingTypeId                   String
  campId                          String?
  coachId                         String?
  bookedByUserId                  String?
  bookingReference                String               @unique
  bookingStatus                   BookingStatus        @default(DRAFT)
  confirmationStatus              ConfirmationStatus   @default(UNCONFIRMED)
  readinessStatus                 ReadinessStatus      @default(WARNING)
  bookingSource                   String?
  bookingDate                     DateTime             @default(now())
  startAt                         DateTime
  endAt                           DateTime
  timezone                        String?
  firstJumpMode                   FirstJumpMode?
  firstJumpLoadNumber             Int?
  arrivalTime                     DateTime?
  notes                           String?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  dropzone                        Dropzone             @relation(fields: [dropzoneId], references: [id])
  bookingType                     BookingType          @relation(fields: [bookingTypeId], references: [id])
  camp                            Camp?                @relation(fields: [campId], references: [id])
  coach                           User?                @relation("BookingCoach", fields: [coachId], references: [id])
  bookedBy                        User?                @relation("BookingBookedBy", fields: [bookedByUserId], references: [id])
  participants                    BookingParticipant[]
  paymentReadiness                PaymentReadiness[]
  ticketReadiness                 TicketReadiness[]
  packerPreferences               PackerPreference[]
  deliveries                      NotificationDelivery[]
  readinessAudits                 ReadinessAudit[]

  @@index([dropzoneId, startAt])
  @@index([campId, startAt])
  @@index([coachId, startAt])
  @@index([bookingStatus, startAt])
  @@index([readinessStatus, startAt])
}

model BookingParticipant {
  id                              String               @id @default(cuid())
  bookingId                       String
  userId                          String?
  teamId                          String?
  participantName                 String
  participantEmail                String?
  participantPhone                String?
  participantRole                 String?
  groupPosition                   Int?
  ticketStatus                    TicketStatus         @default(MANUAL_REVIEW)
  coachingFeeStatus               PaymentStatus        @default(UNPAID)
  depositStatus                   PaymentStatus        @default(UNPAID)
  balanceDueMinor                 Int?                 @default(0)
  packerMode                      PackerMode           @default(UNDECIDED)
  rentalRigRequired               Boolean              @default(false)
  backToBackPreference            Boolean              @default(false)
  preferredGapLoads               Int?
  arrivalConfirmed                Boolean              @default(false)
  arrivedOnSite                   Boolean              @default(false)
  manifestReady                   Boolean              @default(false)
  readinessScore                  Int?
  readinessBlockReason            String?
  waiverStatus                    String?
  documentStatus                  String?
  gearStatus                      String?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  booking                         Booking              @relation(fields: [bookingId], references: [id], onDelete: Cascade)
  user                            User?                @relation(fields: [userId], references: [id])
  team                            Team?                @relation(fields: [teamId], references: [id])
  paymentReadiness                PaymentReadiness[]
  ticketReadiness                 TicketReadiness[]
  packerPreferences               PackerPreference[]
  deliveries                      NotificationDelivery[]
  readinessAudits                 ReadinessAudit[]

  @@index([bookingId])
  @@index([bookingId, ticketStatus])
  @@index([bookingId, coachingFeeStatus])
  @@index([bookingId, manifestReady])
  @@index([userId, createdAt])
}

model Team {
  id                              String               @id @default(cuid())
  dropzoneId                      String
  campId                          String?
  name                            String
  coachId                         String?
  captainUserId                   String?
  ratioLabel                      String?
  notes                           String?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  dropzone                        Dropzone             @relation(fields: [dropzoneId], references: [id])
  camp                            Camp?                @relation(fields: [campId], references: [id])
  coach                           User?                @relation("TeamCoach", fields: [coachId], references: [id])
  captain                         User?                @relation("TeamCaptain", fields: [captainUserId], references: [id])
  participants                    BookingParticipant[]

  @@index([dropzoneId, name])
  @@index([campId])
}

model PaymentReadiness {
  id                              String               @id @default(cuid())
  bookingId                       String
  bookingParticipantId            String
  coachingFeeAmountMinor          Int                  @default(0)
  depositAmountMinor              Int                  @default(0)
  paidAmountMinor                 Int                  @default(0)
  remainingAmountMinor            Int                  @default(0)
  paymentStatus                   PaymentStatus        @default(UNPAID)
  dueBeforeArrival                Boolean              @default(false)
  noShowFeeAmountMinor            Int?
  rentalRigFeeExpectedMinor       Int?
  lastCheckedAt                   DateTime?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  booking                         Booking              @relation(fields: [bookingId], references: [id], onDelete: Cascade)
  participant                     BookingParticipant   @relation(fields: [bookingParticipantId], references: [id], onDelete: Cascade)

  @@index([bookingId])
  @@index([bookingParticipantId])
  @@index([paymentStatus])
}

model TicketReadiness {
  id                              String               @id @default(cuid())
  bookingId                       String
  bookingParticipantId            String
  ticketRequirementType           String?
  requiredJumpCount               Int?
  currentTicketBalance            Int?
  walletBalanceMinor              Int?
  packageBalance                  Int?
  status                          TicketStatus         @default(MANUAL_REVIEW)
  blockMode                       String?
  lastCheckedAt                   DateTime?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  booking                         Booking              @relation(fields: [bookingId], references: [id], onDelete: Cascade)
  participant                     BookingParticipant   @relation(fields: [bookingParticipantId], references: [id], onDelete: Cascade)

  @@index([bookingParticipantId])
  @@index([status])
}

model PackerPreference {
  id                              String               @id @default(cuid())
  bookingId                       String
  bookingParticipantId            String
  mode                            PackerMode           @default(UNDECIDED)
  preferredPackerId               String?
  turnaroundPriority              Int?
  notes                           String?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  booking                         Booking              @relation(fields: [bookingId], references: [id], onDelete: Cascade)
  participant                     BookingParticipant   @relation(fields: [bookingParticipantId], references: [id], onDelete: Cascade)
  preferredPacker                 User?                @relation("PreferredPacker", fields: [preferredPackerId], references: [id])

  @@index([bookingParticipantId])
  @@index([mode])
}

model ReminderProfile {
  id                              String               @id @default(cuid())
  dropzoneId                      String
  name                            String
  active                          Boolean              @default(true)
  send48hReminder                 Boolean              @default(true)
  send24hReminder                 Boolean              @default(true)
  sendDayOfReminder               Boolean              @default(false)
  sendPaymentReminder             Boolean              @default(true)
  sendWeatherChangeReminder       Boolean              @default(true)
  sendOpenSlotReminder            Boolean              @default(false)
  channelDefaultsJson             Json?
  templateSetId                   String?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  dropzone                        Dropzone             @relation(fields: [dropzoneId], references: [id])

  @@index([dropzoneId, active])
}

model NotificationPreference {
  id                              String               @id @default(cuid())
  userId                          String
  bookingId                       String?
  eventType                       String
  emailEnabled                    Boolean              @default(true)
  smsEnabled                      Boolean              @default(false)
  whatsappEnabled                 Boolean              @default(false)
  pushEnabled                     Boolean              @default(false)
  consentEmail                    Boolean              @default(true)
  consentSms                      Boolean              @default(false)
  consentWhatsapp                 Boolean              @default(false)
  consentCapturedAt               DateTime?
  timezone                        String?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  user                            User                 @relation(fields: [userId], references: [id], onDelete: Cascade)
  booking                         Booking?             @relation(fields: [bookingId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([bookingId])
  @@index([userId, eventType])
}

model NotificationTemplate {
  id                              String               @id @default(cuid())
  dropzoneId                      String
  channel                         ChannelType
  eventType                       String
  locale                          String               @default("en")
  subject                         String?
  body                            String
  buttonConfigJson                Json?
  approvalStatus                  String?
  active                          Boolean              @default(true)
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  dropzone                        Dropzone             @relation(fields: [dropzoneId], references: [id])

  @@index([dropzoneId, channel, eventType, locale])
}

model BookingPolicy {
  id                              String               @id @default(cuid())
  dropzoneId                      String
  name                            String
  rescheduleCutoffHours           Int?
  refundCutoffHours               Int?
  noShowFeeAmountMinor            Int?
  lateArrivalRule                 String?
  missedJumpChargeRule            String?
  rentalRigPaymentRule            String?
  active                          Boolean              @default(true)
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  dropzone                        Dropzone             @relation(fields: [dropzoneId], references: [id])

  @@index([dropzoneId, active])
}

model ReadinessAudit {
  id                              String               @id @default(cuid())
  bookingId                       String
  bookingParticipantId            String?
  changedByUserId                 String?
  fieldName                       String
  oldValue                        String?
  newValue                        String?
  reason                          String?
  createdAt                       DateTime             @default(now())

  booking                         Booking              @relation(fields: [bookingId], references: [id], onDelete: Cascade)
  participant                     BookingParticipant?  @relation(fields: [bookingParticipantId], references: [id], onDelete: Cascade)
  changedBy                       User?                @relation("ReadinessAuditChangedBy", fields: [changedByUserId], references: [id])

  @@index([bookingId])
  @@index([bookingParticipantId])
  @@index([changedByUserId])
}

model NotificationDelivery {
  id                              String               @id @default(cuid())
  bookingId                       String?
  bookingParticipantId            String?
  eventType                       String
  channel                         ChannelType
  recipient                       String
  templateId                      String?
  status                          DeliveryStatus       @default(QUEUED)
  providerMessageId               String?
  scheduledFor                    DateTime?
  sentAt                          DateTime?
  deliveredAt                     DateTime?
  failedAt                        DateTime?
  failureReason                   String?
  payloadSnapshotJson             Json?
  createdAt                       DateTime             @default(now())
  updatedAt                       DateTime             @updatedAt

  booking                         Booking?             @relation(fields: [bookingId], references: [id], onDelete: Cascade)
  participant                     BookingParticipant?  @relation(fields: [bookingParticipantId], references: [id], onDelete: Cascade)
  template                        NotificationTemplate? @relation(fields: [templateId], references: [id])

  @@index([bookingId])
  @@index([bookingParticipantId])
  @@index([status, scheduledFor])
  @@index([channel, eventType])
}
```

---

## Relations to add on existing models

### On `User`
Add only what is needed for Phase 1 and Phase 2.

```prisma
model User {
  // existing fields...

  campsAsCoachLead           Camp[]               @relation("CampCoachLead")
  bookingsAsCoach            Booking[]            @relation("BookingCoach")
  bookingsAsBooker           Booking[]            @relation("BookingBookedBy")
  teamsAsCoach               Team[]               @relation("TeamCoach")
  teamsAsCaptain             Team[]               @relation("TeamCaptain")
  readinessAuditsChanged     ReadinessAudit[]     @relation("ReadinessAuditChangedBy")
  preferredPackerFor         PackerPreference[]   @relation("PreferredPacker")
}
```

### On `Dropzone`
```prisma
model Dropzone {
  // existing fields...

  bookingTypes               BookingType[]
  camps                      Camp[]
  bookings                   Booking[]
  teams                      Team[]
  reminderProfiles           ReminderProfile[]
  notificationTemplates      NotificationTemplate[]
  bookingPolicies            BookingPolicy[]
}
```

---

## Recommended phase split

### Migration A
- enums
- BookingType
- Camp
- CampDay
- BookingPolicy
- ReminderProfile

### Migration B
- Booking
- BookingParticipant
- Team

### Migration C
- PaymentReadiness
- TicketReadiness
- PackerPreference
- ReadinessAudit

### Migration D
- NotificationPreference
- NotificationTemplate
- NotificationDelivery

---

## Important notes
- Keep these migrations additive.
- Phase 1 can ship before all notification tables are fully used.
- Do not block UI work on WhatsApp sending.
- Use queue + status tables first, provider integration later.
- Keep `NotificationDelivery.payloadSnapshotJson` because reminder content can change over time.

