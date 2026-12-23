import { describe, expect, it, vi } from 'vitest';
import type { AppSettingsMap, CanteenSupabaseClient } from '@gla-canteen/shared';
import { DEFAULT_SETTINGS } from '@gla-canteen/shared';
import type { EmailSender } from './email.js';
import { evaluateAlertsJob } from './jobs/alerts.js';
import type { Logger } from './logger.js';

function createSilentLogger(): Logger {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

describe('evaluateAlertsJob', () => {
  it('evaluates all alert rules, dedupes unresolved alerts, and emails when notify_email=true', async () => {
    const insertedAlerts: Array<{ rule_key: string; dedupe_key: string; message: string }> = [];
    const existingUnresolvedKeys = new Set<string>([
      'late_count_month:s1:2026-12', // already open -> must be deduped
    ]);

    const supabase = {
      from(table: string) {
        if (table === 'alert_rules') {
          return {
            select: () => ({
              eq: async () => ({
                data: [
                  {
                    key: 'late_count_month',
                    enabled: true,
                    config: { max_late: 5 },
                    notify_email: true,
                  },
                  {
                    key: 'absent_streak',
                    enabled: true,
                    config: { min_streak: 3 },
                    notify_email: true,
                  },
                  {
                    key: 'overtime_spike',
                    enabled: true,
                    config: { max_overtime_minutes: 1800 },
                    notify_email: false,
                  },
                  {
                    key: 'advance_ratio',
                    enabled: true,
                    config: { max_ratio: 0.5 },
                    notify_email: true,
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'staff') {
          return {
            select: () => ({
              eq: async () => ({
                data: [
                  { id: 's1', name: 'Ravi', canteen_id: 'c1' },
                  { id: 's2', name: 'Meera', canteen_id: 'c1' },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'staff_month_stats') {
          return {
            select: (cols: string) => ({
              eq: () => ({
                gte: async () => {
                  if (cols.includes('late_count')) {
                    return {
                      data: [
                        { staff_id: 's1', late_count: 6 },
                        { staff_id: 's2', late_count: 7 },
                      ],
                      error: null,
                    };
                  }
                  return {
                    data: [{ staff_id: 's2', overtime_minutes: 2000 }],
                    error: null,
                  };
                },
              }),
            }),
          };
        }
        if (table === 'attendance') {
          return {
            select: () => ({
              lte: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      { staff_id: 's1', business_date: '2026-12-20', status: 'absent' },
                      { staff_id: 's1', business_date: '2026-12-19', status: 'absent' },
                      { staff_id: 's1', business_date: '2026-12-18', status: 'absent' },
                      { staff_id: 's1', business_date: '2026-12-17', status: 'present' },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'advances') {
          return {
            select: async () => ({
              data: [{ id: 'adv1', staff_id: 's2', amount: 8000 }],
              error: null,
            }),
          };
        }
        if (table === 'advance_recoveries') {
          return {
            select: async () => ({
              data: [{ advance_id: 'adv1', amount: 1000 }],
              error: null,
            }),
          };
        }
        if (table === 'salary_structures') {
          return {
            select: () => ({
              order: async () => ({
                data: [{ staff_id: 's2', base_salary: 10000, effective_from: '2026-01-01' }],
                error: null,
              }),
            }),
          };
        }
        if (table === 'alerts') {
          return {
            select: () => ({
              is: () => ({
                in: async () => ({
                  data: [...existingUnresolvedKeys].map((dedupe_key) => ({ dedupe_key })),
                  error: null,
                }),
              }),
            }),
            insert: async (row: { rule_key: string; dedupe_key: string; message: string }) => {
              insertedAlerts.push(row);
              return { error: null };
            },
          };
        }
        return { select: async () => ({ data: [], error: null }) };
      },
      rpc: async () => ({ data: 'smtp-secret', error: null }),
    } as unknown as CanteenSupabaseClient;

    const sentSubjects: string[] = [];
    const emailSender: EmailSender = {
      send: async (_cfg, msg) => {
        sentSubjects.push(msg.subject);
        return { messageId: 'alert-email-1' };
      },
    };

    const settings: AppSettingsMap = {
      ...DEFAULT_SETTINGS,
      smtp_host: 'smtp.mock.local',
      backup_recipients: ['alerts@gla.ac.in'],
    };

    const res = await evaluateAlertsJob({
      supabase,
      emailSender,
      settings,
      encryptionKey: 'enc',
      smtpFallback: { host: '', user: '', pass: '', from: 'bot@gla.ac.in' },
      now: new Date('2026-12-20T18:00:00+05:30'),
      logger: createSilentLogger(),
    });

    expect(res.evaluated_rules).toBe(4);
    // s1 late_count_month was already unresolved -> deduped; s2 late_count_month, s1 absent_streak, s2 overtime_spike, s2 advance_ratio created (4 new)
    expect(res.created_alerts).toBe(4);
    expect(insertedAlerts.map((a) => a.dedupe_key)).toEqual([
      'late_count_month:s2:2026-12',
      'absent_streak:s1:2026-12-20',
      'overtime_spike:s2:2026-12',
      'advance_ratio:s2:2026-12',
    ]);
    // 3 of the 4 new alerts have notify_email=true
    expect(res.emailed_alerts).toBe(3);
    expect(sentSubjects).toEqual(['[ALERT][GLA Canteen v2] 3 New Staff/Ops Alert(s)']);
  });
});
