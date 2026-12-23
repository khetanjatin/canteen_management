import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Attendance, AttendanceStatus, Holiday, LeaveType } from '@gla-canteen/shared';
import { Badge, Card, Text } from '@/components/ui';
import { buildMonthCalendarCells, CALENDAR_WEEKDAYS } from '@/lib/admin-people-helpers';
import {
  ALL_ATTENDANCE_STATUS_LABELS,
  formatMinutesDuration,
  normalizeTimeHhMm,
} from '@/lib/attendance-helpers';
import { formatDisplayDate, useAppTheme } from '@/lib/theme';

const STATUS_SHORT: Record<AttendanceStatus, string> = {
  present: 'P',
  absent: 'A',
  half_day: '½',
  leave: 'L',
  week_off: 'WO',
  holiday: 'H',
};

export function StaffCalendarGrid({
  monthYm,
  attendanceRows,
  holidays,
  leaveTypes,
}: {
  monthYm: string;
  attendanceRows: readonly Attendance[];
  holidays: readonly Holiday[];
  leaveTypes: readonly LeaveType[];
}) {
  const theme = useAppTheme();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const cells = buildMonthCalendarCells(monthYm);
  const attMap = new Map(attendanceRows.map((r) => [r.business_date, r]));
  const holMap = new Map(holidays.map((h) => [h.holiday_date, h]));
  const leaveMap = new Map(leaveTypes.map((l) => [l.id, l.name]));

  const activeDate = selectedDate ?? attendanceRows[0]?.business_date ?? `${monthYm}-01`;
  const activeAtt = attMap.get(activeDate) ?? null;
  const activeHol = holMap.get(activeDate) ?? null;

  return (
    <Card padding={14} style={styles.card}>
      <Text variant="bodyStrong">Monthly Calendar ({monthYm})</Text>

      <View style={styles.weekRow}>
        {CALENDAR_WEEKDAYS.map((day) => (
          <View key={day} style={styles.weekCell}>
            <Text variant="caption" tone="muted" style={{ fontWeight: '600' }}>
              {day}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((cell) => {
          if (!cell.date || cell.day === null) {
            return <View key={cell.key} style={styles.emptyCell} />;
          }
          const rec = attMap.get(cell.date);
          const hol = holMap.get(cell.date);
          const isSelected = cell.date === activeDate;

          let bg = theme.colors.surface;
          let textColor = theme.colors.textMuted;
          if (rec?.status === 'present') {
            bg = theme.colors.successBg;
            textColor = theme.colors.success;
          } else if (rec?.status === 'absent') {
            bg = theme.colors.dangerBg;
            textColor = theme.colors.danger;
          } else if (rec?.status === 'half_day' || rec?.status === 'leave') {
            bg = theme.colors.warningBg;
            textColor = theme.colors.warning;
          } else if (rec) {
            bg = theme.colors.subtle;
            textColor = theme.colors.textSecondary;
          }

          return (
            <Pressable
              key={cell.key}
              onPress={() => setSelectedDate(cell.date)}
              accessibilityRole="button"
              accessibilityLabel={`${cell.date}, ${rec ? ALL_ATTENDANCE_STATUS_LABELS[rec.status] : hol ? hol.name : 'Unmarked'}`}
              style={[
                styles.dayCell,
                {
                  backgroundColor: bg,
                  borderColor: isSelected ? theme.tokens.colors.accent.solid : theme.colors.border,
                  borderWidth: isSelected ? 2 : 1,
                },
              ]}
            >
              <Text variant="caption" tone="muted" tabular>
                {cell.day}
              </Text>
              <Text variant="caption" style={{ fontWeight: '700', color: textColor }}>
                {rec ? STATUS_SHORT[rec.status] : hol ? 'H' : '·'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View
        style={[
          styles.detailBox,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text variant="bodyStrong">{formatDisplayDate(activeDate)}</Text>
          <Badge
            label={
              activeAtt
                ? ALL_ATTENDANCE_STATUS_LABELS[activeAtt.status]
                : activeHol
                  ? activeHol.name
                  : 'Unmarked'
            }
            tone={
              activeAtt?.status === 'present'
                ? 'success'
                : activeAtt?.status === 'absent'
                  ? 'danger'
                  : activeAtt
                    ? 'warning'
                    : 'neutral'
            }
          />
        </View>
        {activeAtt && (
          <Text variant="small" tone="secondary" tabular>
            {activeAtt.check_in || activeAtt.check_out
              ? `In ${normalizeTimeHhMm(activeAtt.check_in) || '—'} • Out ${normalizeTimeHhMm(activeAtt.check_out) || '—'}`
              : activeAtt.leave_type_id
                ? `Leave: ${leaveMap.get(activeAtt.leave_type_id) ?? 'Leave'}`
                : 'No punch timestamps'}
            {activeAtt.late_minutes > 0 ? ` • Late ${activeAtt.late_minutes}m` : ''}
            {activeAtt.overtime_minutes > 0
              ? ` • OT ${formatMinutesDuration(activeAtt.overtime_minutes)}`
              : ''}
          </Text>
        )}
        {activeAtt?.note && (
          <Text variant="small" tone="muted">
            Note: {activeAtt.note}
          </Text>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  weekRow: { flexDirection: 'row' },
  weekCell: { width: '14.28%', alignItems: 'center', paddingVertical: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  emptyCell: { width: '14.28%', height: 42 },
  dayCell: {
    width: '14.28%',
    height: 42,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailBox: { borderRadius: 8, borderWidth: 1, padding: 10, gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
