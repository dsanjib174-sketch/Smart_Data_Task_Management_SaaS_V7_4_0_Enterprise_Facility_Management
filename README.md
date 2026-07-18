# Smart Data Task Management SaaS V7.4.0

Enterprise Facility Management edition built on the V7.3.4 real-data base.

## New facility functions
- Unified location QR hub with Checklist, Complaint and Inspection options
- Lightweight Service Staff registration using Employee ID + PIN
- Roles for Housekeeping, Supervisor, Security, Maintenance, Pantry and Other
- Location-wise staff assignment and permission control
- Checklist and inspection template linkage to a physical location
- Checklist start/end timestamps, duration, SLA, image evidence and approval
- Frequency logic: exact times, times in a window, weekly/monthly counts, custom interval and dates
- Mandatory not-done reason and rescheduling workflow
- Unified downloadable QR PNG per location
- Multi-tenant isolation for Smart Data and client users

## Render build command
`npm install && npx prisma generate && npm run db:upgrade:v732 && npm run db:upgrade:v733 && npm run db:upgrade:v734 && npm run db:upgrade:v740 && npm run seed`

## Start command
`npm start`

Do not use `--accept-data-loss`.
