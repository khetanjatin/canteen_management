import { ConfirmSheet } from '@/components/ui';

interface UnsavedAttendanceModalProps {
  visible: boolean;
  dirtyCount: number;
  targetLabel: string;
  onDiscardAndProceed: () => void;
  onStay: () => void;
}

export function UnsavedAttendanceModal({
  visible,
  dirtyCount,
  targetLabel,
  onDiscardAndProceed,
  onStay,
}: UnsavedAttendanceModalProps) {
  return (
    <ConfirmSheet
      open={visible}
      onClose={onStay}
      title="Unsaved Attendance Changes"
      message={`You have ${dirtyCount} unsaved attendance change${dirtyCount === 1 ? '' : 's'}. Switching to ${targetLabel} will discard them.`}
      confirmLabel="Discard & Switch"
      cancelLabel="Stay Here"
      confirmVariant="danger"
      onConfirm={() => onDiscardAndProceed()}
    />
  );
}
