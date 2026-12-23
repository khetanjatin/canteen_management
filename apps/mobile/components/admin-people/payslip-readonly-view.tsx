import { StyleSheet, View } from 'react-native';
import { Avatar, Badge, Card, StatTile, Text } from '@/components/ui';
import type { AdminPayslipDetailPayload } from '@/hooks/use-admin-people-queries';
import { formatMinutesDuration } from '@/lib/attendance-helpers';
import { formatDisplayDate, formatInrMoney, useAppTheme } from '@/lib/theme';

export function PayslipReadonlyView({ detail }: { detail: AdminPayslipDetailPayload }) {
  const theme = useAppTheme();
  const { payslip, run, staff, canteen, lines, advance_recoveries, attendance_breakdown } = detail;

  return (
    <View style={styles.wrap}>
      <Card padding={14} style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={styles.identityRow}>
            <Avatar name={staff.name} size={40} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="title">{staff.name}</Text>
              <Text variant="small" tone="secondary">
                {staff.employee_code} • {canteen.name} • {run.month.slice(0, 7)}
              </Text>
            </View>
          </View>
          <Badge
            label={payslip.paid_on ? `Paid ${formatDisplayDate(payslip.paid_on)}` : run.status}
            tone={payslip.paid_on ? 'success' : run.status === 'finalized' ? 'warning' : 'neutral'}
          />
        </View>

        <View style={styles.tilesRow}>
          <StatTile label="Gross Pay" value={formatInrMoney(payslip.gross_pay)} />
          <StatTile
            label="Deductions"
            value={formatInrMoney(payslip.total_deductions)}
            tone="danger"
          />
          <StatTile label="Net Pay" value={formatInrMoney(payslip.net_pay)} tone="accent" />
        </View>
      </Card>

      <Card padding={14} style={styles.card}>
        <Text variant="bodyStrong">Attendance Summary ({payslip.month_days}d)</Text>
        <View style={styles.badges}>
          <Badge label={`Present ${attendance_breakdown.present}d`} tone="success" />
          <Badge label={`Half ${attendance_breakdown.half_day}d`} tone="warning" />
          <Badge label={`Paid Leave ${attendance_breakdown.paid_leave}d`} />
          <Badge label={`Unpaid Leave ${attendance_breakdown.unpaid_leave}d`} />
          <Badge label={`WO ${attendance_breakdown.week_off}d`} />
          <Badge label={`Hol ${attendance_breakdown.holiday}d`} />
          <Badge
            label={`Absent ${attendance_breakdown.absent}d`}
            tone={attendance_breakdown.absent > 0 ? 'danger' : 'neutral'}
          />
          <Badge label={`OT ${formatMinutesDuration(attendance_breakdown.overtime_minutes)}`} />
        </View>
      </Card>

      <Card padding={14} style={styles.card}>
        <Text variant="bodyStrong">Earnings</Text>
        <MoneyRow label="Base Pay" value={payslip.base_pay} />
        <MoneyRow label="Overtime Pay" value={payslip.overtime_pay} />
        {Number(payslip.bonus) > 0 && (
          <MoneyRow label="Bonus / Custom Earnings" value={payslip.bonus} />
        )}
        {lines
          .filter((l) => l.kind === 'earning')
          .map((l) => (
            <MoneyRow key={l.id} label={`+ ${l.label}`} value={l.amount} tone="secondary" />
          ))}
        <View style={[styles.totalBorder, { borderColor: theme.colors.border }]}>
          <MoneyRow label="Gross Pay" value={payslip.gross_pay} bold />
        </View>
      </Card>

      <Card padding={14} style={styles.card}>
        <Text variant="bodyStrong">Deductions</Text>
        <MoneyRow label="PF (Employee)" value={payslip.pf_employee} tone="danger" />
        <MoneyRow label="ESI (Employee)" value={payslip.esi_employee} tone="danger" />
        <MoneyRow label="Advance Recovery" value={payslip.advance_recovery} tone="danger" />
        {advance_recoveries.map((ar) => (
          <Text key={ar.advance_id} variant="caption" tone="muted">
            • Advance ({formatDisplayDate(ar.given_on)}, {formatInrMoney(ar.original_amount)}):
            recovered {formatInrMoney(ar.recovered_here)}
          </Text>
        ))}
        {Number(payslip.other_deductions) > 0 && (
          <MoneyRow label="Other Deductions" value={payslip.other_deductions} tone="danger" />
        )}
        {lines
          .filter((l) => l.kind === 'deduction')
          .map((l) => (
            <MoneyRow key={l.id} label={`- ${l.label}`} value={l.amount} tone="danger" />
          ))}
        <View style={[styles.totalBorder, { borderColor: theme.colors.border }]}>
          <MoneyRow label="Total Deductions" value={payslip.total_deductions} tone="danger" bold />
        </View>
        <Text variant="caption" tone="muted">
          Employer Statutory: PF {formatInrMoney(payslip.pf_employer)} • ESI{' '}
          {formatInrMoney(payslip.esi_employer)}
        </Text>
      </Card>
    </View>
  );
}

function MoneyRow({
  label,
  value,
  tone = 'primary',
  bold,
}: {
  label: string;
  value: number;
  tone?: 'primary' | 'secondary' | 'danger';
  bold?: boolean;
}) {
  return (
    <View style={styles.moneyRow}>
      <Text variant={bold ? 'bodyStrong' : 'small'} tone={tone}>
        {label}
      </Text>
      <Text variant={bold ? 'bodyStrong' : 'small'} tabular tone={tone}>
        {formatInrMoney(value)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  card: { gap: 10 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  tilesRow: { flexDirection: 'row', gap: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  moneyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalBorder: { borderTopWidth: 1, paddingTop: 8, marginTop: 2 },
});
