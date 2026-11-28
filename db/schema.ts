import { pgTable, serial, text, timestamp, integer, date, uniqueIndex, index } from "drizzle-orm/pg-core";

// One row per staff member, keyed by their Netlify Identity user ID.
// Created/updated automatically the first time they use the app.
export const employees = pgTable("employees", {
  id: text().primaryKey(),
  email: text().notNull(),
  fullName: text("full_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
});

// A single block of worked time. `clockOut` is null while the employee is clocked in.
export const timeEntries = pgTable(
  "time_entries",
  {
    id: serial().primaryKey(),
    employeeId: text("employee_id").notNull().references(() => employees.id),
    workDate: date("work_date", { mode: "string" }).notNull(),
    clockIn: timestamp("clock_in", { withTimezone: true }).notNull(),
    clockOut: timestamp("clock_out", { withTimezone: true }),
    breakMinutes: integer("break_minutes").notNull().default(0),
    note: text().notNull().default(""),
    source: text().notNull().default("clock"), // "clock" | "manual"
    editedBy: text("edited_by"), // email of an administrator who last changed this entry, if any
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("time_entries_employee_date_idx").on(t.employeeId, t.workDate)],
);

// Submission/approval state for one employee's timecard in one pay period.
// Pay periods run 1st–15th and 16th–end of month; `periodStart` is the 1st or the 16th.
export const timecards = pgTable(
  "timecards",
  {
    id: serial().primaryKey(),
    employeeId: text("employee_id").notNull().references(() => employees.id),
    periodStart: date("period_start", { mode: "string" }).notNull(),
    status: text().notNull().default("submitted"), // "submitted" | "approved" | "returned"
    submittedAt: timestamp("submitted_at", { withTimezone: true }).defaultNow().notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by"),
    reviewNote: text("review_note").notNull().default(""),
  },
  (t) => [uniqueIndex("timecards_employee_period_idx").on(t.employeeId, t.periodStart)],
);
