'use client';

import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BellOff,
  CheckCircle2,
  Mail,
  Pencil,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { UpsertAlertRuleSchema, type AlertRule, type AlertRuleKey } from '@gla-canteen/shared';
import { useAuth } from '@/components/auth/auth-provider';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RelativeTimestamp, Switch } from '@/components/ui/controls';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { EmptyState, FormField } from '@/components/ui/states';
import { UnderlineTabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type { AlertFilterStatus } from '@/lib/performance/analytics';
import type {
  AlertRowView,
  PerformanceFiltersState,
  PerformanceModulePayload,
} from '@/lib/performance/server';

const RULE_LABELS: Record<
  AlertRuleKey,
  { title: string; field: string; unit: string; description: string }
> = {
  late_count_month: {
    title: 'Monthly Late Count',
    field: 'max_late',
    unit: 'late check-ins / month',
    description: 'Fires when active staff late check-ins meet or exceed this threshold.',
  },
  absent_streak: {
    title: 'Consecutive Absent Streak',
    field: 'min_streak',
    unit: 'consecutive days',
    description: 'Critical alert when consecutive absent days reach this streak.',
  },
  overtime_spike: {
    title: 'Overtime Spike',
    field: 'max_overtime_minutes',
    unit: 'overtime minutes / month',
    description: 'Fires when monthly accumulated overtime minutes reach this ceiling.',
  },
  advance_ratio: {
    title: 'Advance-to-Salary Ratio',
    field: 'max_ratio',
    unit: 'ratio (e.g. 0.5 = 50% of base salary)',
    description: 'Fires when outstanding advance / monthly base salary meets this ratio.',
  },
};

export function AlertsCenterSection({
  data,
  filters,
  onApplyFilters,
  onRefresh,
}: {
  data: PerformanceModulePayload;
  filters: PerformanceFiltersState;
  onApplyFilters: (next: PerformanceFiltersState) => void;
  onRefresh: () => Promise<void>;
}) {
  const { profile } = useAuth();
  const toast = useToast();
  const isSuperAdmin = profile.role === 'super_admin';

  const [evaluating, setEvaluating] = useState(false);

  const [resolveTarget, setResolveTarget] = useState<AlertRowView | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [resolving, setResolving] = useState(false);

  const [snoozeTarget, setSnoozeTarget] = useState<AlertRowView | null>(null);
  const [snoozeHours, setSnoozeHours] = useState('24');
  const [snoozing, setSnoozing] = useState(false);

  const [ruleTarget, setRuleTarget] = useState<AlertRule | null>(null);
  const [ruleEnabled, setRuleEnabled] = useState(true);
  const [ruleNotifyEmail, setRuleNotifyEmail] = useState(false);
  const [ruleThreshold, setRuleThreshold] = useState('');
  const [savingRule, setSavingRule] = useState(false);

  async function handleEvaluateNow() {
    setEvaluating(true);
    try {
      const response = await apiFetch('/api/alerts/evaluate', { method: 'POST' });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        result?: { evaluated_rules: number; created_alerts: number };
      };
      if (!response.ok) {
        toast.error('Evaluation failed', body.error);
        return;
      }
      toast.success(
        'Alert rules evaluated',
        `Evaluated ${body.result?.evaluated_rules ?? 0} enabled rule(s); created ${body.result?.created_alerts ?? 0} new alert(s).`,
      );
      await onRefresh();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not evaluate alert rules.');
      }
    } finally {
      setEvaluating(false);
    }
  }

  async function handleResolveSubmit(e: FormEvent) {
    e.preventDefault();
    if (!resolveTarget) return;
    setResolving(true);
    try {
      const response = await apiFetch(`/api/alerts/${resolveTarget.id}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: resolveNote.trim() || null }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Could not resolve alert', body.error);
        return;
      }
      toast.success('Alert resolved');
      setResolveTarget(null);
      setResolveNote('');
      await onRefresh();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to resolve alert.');
      }
    } finally {
      setResolving(false);
    }
  }

  async function handleSnoozeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!snoozeTarget) return;
    const hours = Number.parseInt(snoozeHours, 10);
    if (!Number.isFinite(hours) || hours < 1 || hours > 720) {
      toast.error('Invalid duration', 'Snooze hours must be between 1 and 720.');
      return;
    }

    setSnoozing(true);
    try {
      const response = await apiFetch(`/api/alerts/${snoozeTarget.id}/snooze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hours }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Could not snooze alert', body.error);
        return;
      }
      toast.success('Alert snoozed', `Snoozed for ${hours} hour(s).`);
      setSnoozeTarget(null);
      await onRefresh();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to snooze alert.');
      }
    } finally {
      setSnoozing(false);
    }
  }

  async function handleReopen(alertId: string) {
    try {
      const response = await apiFetch(`/api/alerts/${alertId}/reopen`, { method: 'POST' });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Could not reopen alert', body.error);
        return;
      }
      toast.success('Alert reopened');
      await onRefresh();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to reopen alert.');
      }
    }
  }

  function openRuleEditor(rule: AlertRule) {
    const key = rule.key as AlertRuleKey;
    const meta = RULE_LABELS[key];
    const cfg = (rule.config ?? {}) as Record<string, unknown>;
    const val = meta ? cfg[meta.field] : '';
    setRuleTarget(rule);
    setRuleEnabled(rule.enabled);
    setRuleNotifyEmail(rule.notify_email);
    setRuleThreshold(val !== undefined && val !== null ? String(val) : '');
  }

  async function handleRuleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!ruleTarget) return;
    const key = ruleTarget.key as AlertRuleKey;
    const meta = RULE_LABELS[key];
    if (!meta) return;

    const numVal = Number(ruleThreshold);
    const payload = {
      key,
      enabled: ruleEnabled,
      notify_email: ruleNotifyEmail,
      config: { [meta.field]: numVal },
    };

    const parsed = UpsertAlertRuleSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error('Validation error', parsed.error.issues[0]?.message);
      return;
    }

    setSavingRule(true);
    try {
      const response = await apiFetch('/api/alerts/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Could not update alert rule', body.error);
        return;
      }
      toast.success(
        'Alert rule updated',
        'Scorecard thresholds & worker evaluation use new values immediately.',
      );
      setRuleTarget(null);
      await onRefresh();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to save alert rule.');
      }
    } finally {
      setSavingRule(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Alerts Center</CardTitle>
            <CardDescription>
              Operational alerts raised by the background worker or on-demand rule scan. Snooze
              preserves dedupe until expiry.
            </CardDescription>
          </div>
          <Button onClick={handleEvaluateNow} loading={evaluating}>
            <RefreshCw
              className={`size-4 ${evaluating ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{evaluating ? 'Scanning...' : 'Evaluate Rules Now'}</span>
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <UnderlineTabs
            value={filters.alertStatus}
            onChange={(nextStatus: AlertFilterStatus) =>
              onApplyFilters({ ...filters, alertStatus: nextStatus })
            }
            tabs={[
              { id: 'active', label: 'Active', count: data.alertCounts.active },
              { id: 'snoozed', label: 'Snoozed', count: data.alertCounts.snoozed },
              { id: 'resolved', label: 'Resolved', count: data.alertCounts.resolved },
              { id: 'all', label: 'All', count: data.alertCounts.total },
            ]}
          />

          <div className="space-y-2">
            {data.alerts.length === 0 ? (
              <EmptyState
                title="No alerts in this queue"
                description={`No ${filters.alertStatus === 'all' ? '' : filters.alertStatus} alerts right now.`}
              />
            ) : (
              data.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex flex-col justify-between gap-3 rounded-ds-md border border-hairline bg-canvas p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        status={alert.severity === 'critical' ? 'critical' : 'low'}
                        label={alert.severity.toUpperCase()}
                      />
                      <Badge variant="secondary" className="font-mono">
                        {alert.rule_key}
                      </Badge>
                      {alert.canteen_name ? (
                        <span className="text-caption text-ink-secondary">
                          {alert.canteen_name}
                        </span>
                      ) : null}
                      {alert.is_snoozed && alert.snoozed_until ? (
                        <StatusBadge status="snoozed" label="Snoozed" />
                      ) : null}
                      {alert.resolved_at ? <StatusBadge status="resolved" /> : null}
                    </div>
                    <p className="text-body font-medium text-ink-primary">{alert.message}</p>
                    <p className="text-caption text-ink-muted">
                      Created <RelativeTimestamp iso={alert.created_at} />
                      {alert.resolution_note ? ` · Note: ${alert.resolution_note}` : ''}
                      {alert.resolved_by_label ? ` · By ${alert.resolved_by_label}` : ''}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    {!alert.resolved_at ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setSnoozeHours('24');
                            setSnoozeTarget(alert);
                          }}
                        >
                          <BellOff className="size-3.5" aria-hidden="true" />
                          <span>Snooze</span>
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setResolveNote('');
                            setResolveTarget(alert);
                          }}
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          <span>Resolve</span>
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleReopen(alert.id)}
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        <span>Reopen</span>
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-status-locked-text" aria-hidden="true" />
              <span>
                Configured Alert Rules (<code>alert_rules</code>)
              </span>
            </CardTitle>
            <CardDescription>
              All Performance dashboard breach indicators and worker jobs read thresholds from this
              table.
            </CardDescription>
          </div>
          {!isSuperAdmin ? <Badge variant="secondary">Super Admin only to edit</Badge> : null}
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-ds-md border border-hairline">
            <table className="w-full text-left text-small">
              <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                <tr>
                  <th className="px-3 py-2 font-medium">Rule</th>
                  <th className="px-3 py-2 font-medium">Threshold</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Email Notification</th>
                  {isSuperAdmin ? (
                    <th className="px-3 py-2 text-right font-medium">Configure</th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {data.alertRules.map((rule) => {
                  const key = rule.key as AlertRuleKey;
                  const meta = RULE_LABELS[key];
                  const cfg = (rule.config ?? {}) as Record<string, unknown>;
                  const val = meta ? cfg[meta.field] : JSON.stringify(cfg);

                  return (
                    <tr key={rule.key}>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-ink-primary">{meta?.title ?? rule.key}</p>
                        <p className="text-caption text-ink-muted">
                          <code>{rule.key}</code> &mdash; {meta?.description ?? ''}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums">
                        {String(val ?? '—')}{' '}
                        <span className="font-sans text-caption text-ink-muted">
                          {meta?.unit ?? ''}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          status={rule.enabled ? 'active' : 'inactive'}
                          label={rule.enabled ? 'Enabled' : 'Disabled'}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant={rule.notify_email ? 'accent' : 'outline'} className="gap-1">
                          <Mail className="size-3" aria-hidden="true" />
                          <span>{rule.notify_email ? 'Email On' : 'In-App Only'}</span>
                        </Badge>
                      </td>
                      {isSuperAdmin ? (
                        <td className="px-3 py-2.5 text-right">
                          <Button size="sm" variant="ghost" onClick={() => openRuleEditor(rule)}>
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Resolve Dialog */}
      <Dialog
        open={Boolean(resolveTarget)}
        onOpenChange={(open) => !open && setResolveTarget(null)}
      >
        <DialogContent onClose={() => setResolveTarget(null)}>
          <form onSubmit={handleResolveSubmit}>
            <DialogHeader>
              <DialogTitle>Resolve Alert</DialogTitle>
              <DialogDescription>{resolveTarget?.message}</DialogDescription>
            </DialogHeader>
            <DialogBody>
              <FormField label="Resolution Note (Optional)" htmlFor="resolve-note">
                <Input
                  id="resolve-note"
                  value={resolveNote}
                  onChange={(e) => setResolveNote(e.target.value)}
                  placeholder="e.g. Verified approved medical leave with manager"
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setResolveTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={resolving}>
                Mark Resolved
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Snooze Dialog */}
      <Dialog open={Boolean(snoozeTarget)} onOpenChange={(open) => !open && setSnoozeTarget(null)}>
        <DialogContent onClose={() => setSnoozeTarget(null)}>
          <form onSubmit={handleSnoozeSubmit}>
            <DialogHeader>
              <DialogTitle>Snooze Alert</DialogTitle>
              <DialogDescription>
                Temporarily hide this alert from the Active queue without resolving it.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <div className="flex flex-wrap gap-1.5">
                {['4', '24', '72', '168'].map((h) => (
                  <Button
                    key={h}
                    type="button"
                    size="sm"
                    variant={snoozeHours === h ? 'primary' : 'secondary'}
                    onClick={() => setSnoozeHours(h)}
                  >
                    {h === '168' ? '7 days (168h)' : `${h} hours`}
                  </Button>
                ))}
              </div>
              <FormField label="Custom Snooze Duration (Hours, 1–720)" htmlFor="snooze-hours">
                <Input
                  id="snooze-hours"
                  type="number"
                  min="1"
                  max="720"
                  className="tabular-nums"
                  value={snoozeHours}
                  onChange={(e) => setSnoozeHours(e.target.value)}
                  required
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setSnoozeTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={snoozing}>
                Confirm Snooze
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Alert Rule Editor Drawer */}
      <Drawer
        open={Boolean(ruleTarget)}
        onOpenChange={(open) => !open && setRuleTarget(null)}
        title={
          ruleTarget
            ? `Rule · ${RULE_LABELS[ruleTarget.key as AlertRuleKey]?.title ?? ruleTarget.key}`
            : 'Configure Rule'
        }
        description={
          ruleTarget ? (RULE_LABELS[ruleTarget.key as AlertRuleKey]?.description ?? '') : ''
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRuleTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="alert-rule-form" loading={savingRule}>
              Save Rule
            </Button>
          </div>
        }
      >
        <form id="alert-rule-form" onSubmit={handleRuleSubmit} className="space-y-4">
          <FormField
            label={`Threshold (${
              ruleTarget ? (RULE_LABELS[ruleTarget.key as AlertRuleKey]?.unit ?? 'value') : ''
            })`}
            htmlFor="rule-threshold"
            required
          >
            <Input
              id="rule-threshold"
              type="number"
              step={ruleTarget?.key === 'advance_ratio' ? '0.05' : '1'}
              min={
                ruleTarget?.key === 'overtime_spike'
                  ? '0'
                  : ruleTarget?.key === 'advance_ratio'
                    ? '0.05'
                    : '1'
              }
              className="tabular-nums"
              value={ruleThreshold}
              onChange={(e) => setRuleThreshold(e.target.value)}
              required
            />
          </FormField>

          <div className="space-y-2 rounded-ds-md border border-hairline p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-body font-medium text-ink-primary">
                Rule Enabled (evaluate &amp; highlight breaches)
              </span>
              <Switch checked={ruleEnabled} onCheckedChange={setRuleEnabled} />
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-hairline pt-2">
              <span className="text-body font-medium text-ink-primary">
                Send Email Notification to configured recipients
              </span>
              <Switch checked={ruleNotifyEmail} onCheckedChange={setRuleNotifyEmail} />
            </div>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
