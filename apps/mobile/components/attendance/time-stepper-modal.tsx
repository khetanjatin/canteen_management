import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BottomSheet, Button, Card, Text } from '@/components/ui';
import { addMinutesToHhMm, normalizeTimeHhMm } from '@/lib/attendance-helpers';
import { hapticSelection } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';

interface TimeStepperModalProps {
  visible: boolean;
  title: string;
  initialTime: string;
  shiftDefaultTime: string;
  onSelect: (hhMm: string) => void;
  onClose: () => void;
}

export function TimeStepperModal(props: TimeStepperModalProps) {
  if (!props.visible) return null;
  return <TimeStepperModalBody key={`${props.title}:${props.initialTime}`} {...props} />;
}

function TimeStepperModalBody({
  visible,
  title,
  initialTime,
  shiftDefaultTime,
  onSelect,
  onClose,
}: TimeStepperModalProps) {
  const theme = useAppTheme();
  const [value, setValue] = useState(
    normalizeTimeHhMm(initialTime) || normalizeTimeHhMm(shiftDefaultTime) || '09:00',
  );

  function step(delta: number) {
    hapticSelection();
    setValue((prev) => addMinutesToHhMm(prev, delta));
  }

  return (
    <BottomSheet
      open={visible}
      onClose={onClose}
      title={title}
      subtitle={`Shift default: ${normalizeTimeHhMm(shiftDefaultTime) || '09:00'}`}
      snapPoints={['54%', '75%']}
      scrollable
      footer={
        <View style={styles.footer}>
          <Button
            title="Cancel"
            variant="secondary"
            size="compact"
            style={{ flex: 1 }}
            onPress={onClose}
          />
          <Button
            title={`Set ${value}`}
            variant="primary"
            size="compact"
            style={{ flex: 1 }}
            onPress={() => {
              onSelect(value);
              onClose();
            }}
          />
        </View>
      }
    >
      <View style={styles.content}>
        <Card padding={14} style={[styles.displayCard, { backgroundColor: theme.colors.surface }]}>
          <Text variant="display" tabular style={styles.timeValue}>
            {value}
          </Text>
          <Button
            title="Use shift default"
            variant="ghost"
            size="compact"
            onPress={() => {
              hapticSelection();
              setValue(normalizeTimeHhMm(shiftDefaultTime) || '09:00');
            }}
          />
        </Card>

        <View style={styles.stepRow}>
          <Button
            title="-30m"
            variant="secondary"
            size="compact"
            style={styles.stepBtn}
            onPress={() => step(-30)}
          />
          <Button
            title="-15m"
            variant="secondary"
            size="compact"
            style={styles.stepBtn}
            onPress={() => step(-15)}
          />
          <Button
            title="-5m"
            variant="secondary"
            size="compact"
            style={styles.stepBtn}
            onPress={() => step(-5)}
          />
        </View>

        <View style={styles.stepRow}>
          <Button
            title="+5m"
            variant="secondary"
            size="compact"
            style={styles.stepBtn}
            onPress={() => step(5)}
          />
          <Button
            title="+15m"
            variant="secondary"
            size="compact"
            style={styles.stepBtn}
            onPress={() => step(15)}
          />
          <Button
            title="+30m"
            variant="secondary"
            size="compact"
            style={styles.stepBtn}
            onPress={() => step(30)}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 10 },
  displayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timeValue: { fontSize: 32, lineHeight: 36 },
  stepRow: { flexDirection: 'row', gap: 8 },
  stepBtn: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
});
