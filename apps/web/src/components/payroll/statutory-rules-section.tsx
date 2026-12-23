'use client';

import { useState, type FormEvent } from 'react';
import { Pencil, Plus, ShieldAlert } from 'lucide-react';
import { UpsertStatutoryRuleSchema, type StatutoryRule } from '@gla-canteen/shared';
import { formatDisplayDate } from '@gla-canteen/shared/design/tokens';
import { useAuth } from '@/components/auth/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { FormField } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import { formatInr } from '@/lib/payroll/helpers';
import type { PayrollModulePayload } from '@/lib/payroll/server';

interface RuleFormState {
  id?: string;
  code: string;
  employee_rate: string;
  employer_rate: string;
  wage_ceiling: string;
  effective_from: string;
}

export function StatutoryRulesSection({
  data,
  onRefresh,
}: {
  data: PayrollModulePayload;
  onRefresh: () => Promise<void>;
}) {
  const { profile } = useAuth();
  const toast = useToast();
  const isSuperAdmin = profile.role === 'super_admin';

  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<RuleFormState>({
    code: 'PF',
    employee_rate: '12.000',
    employer_rate: '12.000',
    wage_ceiling: '15000',
    effective_from: data.serverBusinessDate,
  });

  function openCreate() {
    setForm({
      code: 'PF',
      employee_rate: '12.000',
      employer_rate: '12.000',
      wage_ceiling: '15000',
      effective_from: data.serverBusinessDate,
    });
    setDialogOpen(true);
  }

  function openEdit(rule: StatutoryRule) {
    setForm({
      id: rule.id,
      code: rule.code,
      employee_rate: String(rule.employee_rate),
      employer_rate: String(rule.employer_rate),
      wage_ceiling: rule.wage_ceiling !== null ? String(rule.wage_ceiling) : '',
      effective_from: rule.effective_from,
    });
    setDialogOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = UpsertStatutoryRuleSchema.safeParse({
      id: form.id,
      code: form.code.trim().toUpperCase(),
      employee_rate: Number(form.employee_rate),
      employer_rate: Number(form.employer_rate),
      wage_ceiling: form.wage_ceiling.trim() === '' ? null : Number(form.wage_ceiling),
      effective_from: form.effective_from,
    });
    if (!parsed.success) {
      toast.error('Validation error', parsed.error.issues[0]?.message);
      return;
    }

    setSaving(true);
    try {
      const response = await apiFetch('/api/payroll/statutory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const resBody = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Could not save statutory rule', resBody.error);
        return;
      }
      toast.success(
        'Statutory rule saved',
        `${parsed.data.code} effective ${parsed.data.effective_from} is active.`,
      );
      setDialogOpen(false);
      await onRefresh();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to save statutory rule.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-[#FDE68A] bg-status-locked-soft/60">
        <CardContent className="flex items-start gap-3 py-4 text-small text-status-locked-text">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <strong>Accountant Verification Note:</strong> Statutory contribution rates and wage
            ceilings are stored as data rather than hardcoded constants. Verify PF (Base Pay cap)
            and ESI (Gross Pay cap) with your accountant before finalizing production runs. Only{' '}
            <code>super_admin</code> can modify these rules.
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Statutory Rules (Effective-Dated)</CardTitle>
            <CardDescription>
              Draft payroll generation selects the newest rule whose effective date is on or before
              the first day of the payroll month.
            </CardDescription>
          </div>
          {isSuperAdmin ? (
            <Button onClick={openCreate}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Add Rule Revision</span>
            </Button>
          ) : (
            <Badge variant="secondary">Read-only for Admin</Badge>
          )}
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-ds-md border border-hairline">
            <table className="w-full text-left text-small">
              <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                <tr>
                  <th className="px-3 py-2 font-medium">Code</th>
                  <th className="px-3 py-2 font-medium">Effective From</th>
                  <th className="px-3 py-2 text-right font-medium">Employee Rate</th>
                  <th className="px-3 py-2 text-right font-medium">Employer Rate</th>
                  <th className="px-3 py-2 text-right font-medium">Wage Ceiling</th>
                  {isSuperAdmin ? <th className="px-3 py-2 text-right font-medium">Edit</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {data.statutoryRules.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isSuperAdmin ? 6 : 5}
                      className="px-3 py-8 text-center text-ink-muted"
                    >
                      No statutory rules configured yet.
                    </td>
                  </tr>
                ) : (
                  data.statutoryRules.map((rule) => (
                    <tr key={rule.id}>
                      <td className="px-3 py-2.5 font-mono font-semibold text-ink-primary">
                        {rule.code}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums">
                        {formatDisplayDate(rule.effective_from) || rule.effective_from}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {rule.employee_rate}%
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {rule.employer_rate}%
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {rule.wage_ceiling !== null ? formatInr(rule.wage_ceiling) : 'No ceiling'}
                      </td>
                      {isSuperAdmin ? (
                        <td className="px-3 py-2.5 text-right">
                          <Button size="sm" variant="ghost" onClick={() => openEdit(rule)}>
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Drawer
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={form.id ? 'Edit Statutory Rule' : 'Add Statutory Rule Revision'}
        description="Use codes PF or ESI to configure payroll deductions. Changes are audit-logged."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="statutory-rule-form" loading={saving}>
              Save Rule
            </Button>
          </div>
        }
      >
        <form id="statutory-rule-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Rule Code" htmlFor="stat-code" required>
              <Input
                id="stat-code"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="PF or ESI"
                required
              />
            </FormField>
            <FormField label="Effective From" htmlFor="stat-eff" required>
              <DatePicker
                id="stat-eff"
                value={form.effective_from}
                onChange={(val) => setForm({ ...form, effective_from: val })}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField label="Employee Rate (%)" htmlFor="stat-emp" required>
              <Input
                id="stat-emp"
                type="number"
                min="0"
                max="100"
                step="0.001"
                className="tabular-nums"
                value={form.employee_rate}
                onChange={(e) => setForm({ ...form, employee_rate: e.target.value })}
                required
              />
            </FormField>
            <FormField label="Employer Rate (%)" htmlFor="stat-empr" required>
              <Input
                id="stat-empr"
                type="number"
                min="0"
                max="100"
                step="0.001"
                className="tabular-nums"
                value={form.employer_rate}
                onChange={(e) => setForm({ ...form, employer_rate: e.target.value })}
                required
              />
            </FormField>
            <FormField label="Wage Ceiling (INR)" htmlFor="stat-ceil">
              <Input
                id="stat-ceil"
                type="number"
                min="0"
                step="0.01"
                placeholder="Optional"
                className="tabular-nums"
                value={form.wage_ceiling}
                onChange={(e) => setForm({ ...form, wage_ceiling: e.target.value })}
              />
            </FormField>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
