import { businessDate, type AppSettingsMap, type CanteenSupabaseClient } from '@gla-canteen/shared';
import { resolveSmtpConfig, type EmailSender } from '../email.js';
import type { Logger } from '../logger.js';

interface NewAlertCandidate {
  rule_key: string;
  staff_id: string | null;
  canteen_id: string | null;
  severity: string;
  message: string;
  dedupe_key: string;
  notify_email: boolean;
}

export interface EvaluateAlertsResult {
  evaluated_rules: number;
  created_alerts: number;
  emailed_alerts: number;
}

export async function evaluateAlertsJob(params: {
  supabase: CanteenSupabaseClient;
  emailSender: EmailSender;
  settings: AppSettingsMap;
  encryptionKey: string;
  smtpFallback: {
    host: string;
    port?: number;
    user: string;
    pass: string;
    from: string;
  };
  now?: Date;
  logger: Logger;
}): Promise<EvaluateAlertsResult> {
  const {
    supabase,
    emailSender,
    settings,
    encryptionKey,
    smtpFallback,
    now = new Date(),
    logger,
  } = params;

  const { data: rules, error: rulesErr } = await supabase
    .from('alert_rules')
    .select('key, enabled, config, notify_email')
    .eq('enabled', true);

  if (rulesErr) {
    throw new Error(`Failed loading alert_rules: ${rulesErr.message}`);
  }

  const enabledRules = rules ?? [];
  if (enabledRules.length === 0) {
    return { evaluated_rules: 0, created_alerts: 0, emailed_alerts: 0 };
  }

  const today = businessDate(now, settings.timezone, settings.business_day_cutoff_hours);
  const currentYm = today.slice(0, 7);
  const currentMonth = `${currentYm}-01`;

  const { data: staffRows } = await supabase
    .from('staff')
    .select('id, name, canteen_id')
    .eq('is_active', true);

  const staffMap = new Map((staffRows ?? []).map((s) => [s.id, s]));
  const candidates: NewAlertCandidate[] = [];

  for (const rule of enabledRules) {
    const cfg = (rule.config ?? {}) as Record<string, unknown>;

    if (rule.key === 'late_count_month') {
      const maxLate = Number(cfg.max_late ?? 5);
      const { data: stats } = await supabase
        .from('staff_month_stats')
        .select('staff_id, late_count')
        .eq('month', currentMonth)
        .gte('late_count', maxLate);

      for (const row of stats ?? []) {
        const staff = staffMap.get(row.staff_id);
        if (!staff) continue;
        candidates.push({
          rule_key: rule.key,
          staff_id: staff.id,
          canteen_id: staff.canteen_id,
          severity: 'warning',
          message: `${staff.name} has ${row.late_count} late check-ins in ${currentYm} (threshold ${maxLate}).`,
          dedupe_key: `${rule.key}:${staff.id}:${currentYm}`,
          notify_email: rule.notify_email,
        });
      }
    } else if (rule.key === 'overtime_spike') {
      const maxOt = Number(cfg.max_overtime_minutes ?? 1800);
      const { data: stats } = await supabase
        .from('staff_month_stats')
        .select('staff_id, overtime_minutes')
        .eq('month', currentMonth)
        .gte('overtime_minutes', maxOt);

      for (const row of stats ?? []) {
        const staff = staffMap.get(row.staff_id);
        if (!staff) continue;
        candidates.push({
          rule_key: rule.key,
          staff_id: staff.id,
          canteen_id: staff.canteen_id,
          severity: 'warning',
          message: `${staff.name} logged ${row.overtime_minutes} overtime minutes in ${currentYm} (threshold ${maxOt}).`,
          dedupe_key: `${rule.key}:${staff.id}:${currentYm}`,
          notify_email: rule.notify_email,
        });
      }
    } else if (rule.key === 'absent_streak') {
      const minStreak = Number(cfg.min_streak ?? 3);
      const { data: attRows } = await supabase
        .from('attendance')
        .select('staff_id, business_date, status')
        .lte('business_date', today)
        .order('business_date', { ascending: false })
        .limit(1000);

      const byStaff = new Map<string, Array<{ business_date: string; status: string }>>();
      for (const r of attRows ?? []) {
        const arr = byStaff.get(r.staff_id) ?? [];
        arr.push({ business_date: r.business_date, status: r.status });
        byStaff.set(r.staff_id, arr);
      }

      for (const [staffId, rows] of byStaff.entries()) {
        const staff = staffMap.get(staffId);
        if (!staff) continue;
        let streak = 0;
        for (const r of rows) {
          if (r.status === 'absent') streak += 1;
          else break;
        }
        if (streak >= minStreak && rows[0]) {
          candidates.push({
            rule_key: rule.key,
            staff_id: staff.id,
            canteen_id: staff.canteen_id,
            severity: 'critical',
            message: `${staff.name} has an absent streak of ${streak} days through ${rows[0].business_date}.`,
            dedupe_key: `${rule.key}:${staff.id}:${rows[0].business_date}`,
            notify_email: rule.notify_email,
          });
        }
      }
    } else if (rule.key === 'advance_ratio') {
      const maxRatio = Number(cfg.max_ratio ?? 0.5);
      const { data: advances } = await supabase.from('advances').select('id, staff_id, amount');
      const { data: recoveries } = await supabase
        .from('advance_recoveries')
        .select('advance_id, amount');
      const { data: structures } = await supabase
        .from('salary_structures')
        .select('staff_id, base_salary, effective_from')
        .order('effective_from', { ascending: false });

      const recoveredByAdv = new Map<string, number>();
      for (const rec of recoveries ?? []) {
        recoveredByAdv.set(rec.advance_id, (recoveredByAdv.get(rec.advance_id) ?? 0) + rec.amount);
      }

      const outstandingByStaff = new Map<string, number>();
      for (const adv of advances ?? []) {
        const rem = adv.amount - (recoveredByAdv.get(adv.id) ?? 0);
        if (rem > 0) {
          outstandingByStaff.set(adv.staff_id, (outstandingByStaff.get(adv.staff_id) ?? 0) + rem);
        }
      }

      const baseByStaff = new Map<string, number>();
      for (const st of structures ?? []) {
        if (!baseByStaff.has(st.staff_id)) {
          baseByStaff.set(st.staff_id, st.base_salary);
        }
      }

      for (const [staffId, outstanding] of outstandingByStaff.entries()) {
        const staff = staffMap.get(staffId);
        const base = baseByStaff.get(staffId);
        if (!staff || !base || base <= 0) continue;
        const ratio = outstanding / base;
        if (ratio >= maxRatio) {
          candidates.push({
            rule_key: rule.key,
            staff_id: staff.id,
            canteen_id: staff.canteen_id,
            severity: 'warning',
            message: `${staff.name} has outstanding advances of ${outstanding.toFixed(2)} (${(ratio * 100).toFixed(0)}% of base salary).`,
            dedupe_key: `${rule.key}:${staff.id}:${currentYm}`,
            notify_email: rule.notify_email,
          });
        }
      }
    }
  }

  if (candidates.length === 0) {
    return { evaluated_rules: enabledRules.length, created_alerts: 0, emailed_alerts: 0 };
  }

  const dedupeKeys = candidates.map((c) => c.dedupe_key);
  const { data: existingAlerts } = await supabase
    .from('alerts')
    .select('dedupe_key')
    .is('resolved_at', null)
    .in('dedupe_key', dedupeKeys);

  const existingSet = new Set((existingAlerts ?? []).map((a) => a.dedupe_key).filter(Boolean));
  const fresh = candidates.filter((c) => !existingSet.has(c.dedupe_key));

  if (fresh.length === 0) {
    return { evaluated_rules: enabledRules.length, created_alerts: 0, emailed_alerts: 0 };
  }

  let createdCount = 0;
  const createdForEmail: NewAlertCandidate[] = [];

  for (const item of fresh) {
    const { error: insertErr } = await supabase.from('alerts').insert({
      rule_key: item.rule_key,
      staff_id: item.staff_id,
      canteen_id: item.canteen_id,
      severity: item.severity,
      message: item.message,
      dedupe_key: item.dedupe_key,
    });
    if (!insertErr) {
      createdCount += 1;
      if (item.notify_email) {
        createdForEmail.push(item);
      }
    }
  }

  let emailedAlerts = 0;
  if (createdForEmail.length > 0 && settings.backup_recipients.length > 0) {
    const smtpConfig = await resolveSmtpConfig({
      supabase,
      settings,
      encryptionKey,
      fallback: smtpFallback,
    });
    if (smtpConfig.host) {
      await emailSender.send(smtpConfig, {
        to: settings.backup_recipients,
        subject: `[ALERT][GLA Canteen v2] ${createdForEmail.length} New Staff/Ops Alert(s)`,
        text: createdForEmail.map((a) => `- [${a.severity.toUpperCase()}] ${a.message}`).join('\n'),
      });
      emailedAlerts = createdForEmail.length;
    }
  }

  logger.info('alerts.evaluated', {
    evaluated_rules: enabledRules.length,
    created_alerts: createdCount,
    emailed_alerts: emailedAlerts,
  });

  return {
    evaluated_rules: enabledRules.length,
    created_alerts: createdCount,
    emailed_alerts: emailedAlerts,
  };
}
