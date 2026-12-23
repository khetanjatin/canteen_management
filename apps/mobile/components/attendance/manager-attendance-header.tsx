import { CalendarDays, CheckCheck } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { Badge, Button, Card, DatePillStrip, Text } from '@/components/ui';
import { useAppTheme } from '@/lib/theme';

interface ManagerAttendanceHeaderProps {
  editableDates: string[];
  activeDate: string;
  todayDate: string;
  onSelectDate: (date: string) => void;
  completion: {
    markedCount: number;
    totalCount: number;
    pendingCount: number;
    percent: number;
  };
  holidayName?: string | null;
  writesDisabled: boolean;
  staffCount: number;
  onMarkAllPresent: () => void;
}

export function ManagerAttendanceHeader({
  editableDates,
  activeDate,
  todayDate,
  onSelectDate,
  completion,
  holidayName,
  writesDisabled,
  staffCount,
  onMarkAllPresent,
}: ManagerAttendanceHeaderProps) {
  const theme = useAppTheme();
  const isComplete = completion.totalCount > 0 && completion.pendingCount === 0;

  return (
    <Card padding={14} style={styles.card}>
      <View style={styles.rowBetween}>
        <View style={styles.leftTitle}>
          <Text variant="caption" tone="muted" style={styles.kicker}>
            DAY COMPLETION
          </Text>
          <View style={styles.countRow}>
            <Text variant="title" tabular>
              {completion.markedCount}/{completion.totalCount} marked
            </Text>
            {holidayName ? (
              <Badge label={holidayName} tone="info" />
            ) : isComplete ? (
              <Badge label="Complete" tone="success" />
            ) : (
              <Badge label={`${completion.pendingCount} left`} tone="warning" />
            )}
          </View>
        </View>

        <Button
          title="Mark all present"
          variant="ghost"
          size="compact"
          style={styles.markAllBtn}
          disabled={writesDisabled || staffCount === 0}
          icon={<CheckCheck size={15} color={theme.tokens.colors.accent.solid} />}
          onPress={onMarkAllPresent}
        />
      </View>

      <View style={[styles.progressTrack, { backgroundColor: theme.colors.subtle }]}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${Math.max(4, completion.percent)}%`,
              backgroundColor: isComplete ? theme.colors.success : theme.tokens.colors.accent.solid,
            },
          ]}
        />
      </View>

      <View style={styles.dateHeaderRow}>
        <CalendarDays size={13} color={theme.colors.textMuted} />
        <Text variant="caption" tone="muted">
          EDITABLE DATES
        </Text>
      </View>

      <DatePillStrip
        dates={editableDates}
        selectedDate={activeDate}
        todayDate={todayDate}
        onSelectDate={onSelectDate}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  leftTitle: {
    flex: 1,
    gap: 2,
  },
  kicker: {
    letterSpacing: 0.6,
    fontWeight: '600',
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  markAllBtn: {
    paddingHorizontal: 10,
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  dateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
});
