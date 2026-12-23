import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
  type BottomSheetBackdropProps,
  type BottomSheetFooterProps,
} from '@gorhom/bottom-sheet';
import { X } from 'lucide-react-native';
import { useAppTheme } from '@/lib/theme';
import { Button, IconButton } from './buttons';
import { Input } from './inputs';
import { InBottomSheetContext, useInBottomSheet } from './sheet-context';
import { Text } from './text';

export { useInBottomSheet };

const DEFAULT_SNAP_POINTS = ['62%', '90%'] as const;

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  snapPoints: customSnapPoints,
  scrollable = true,
  footer,
  children,
  contentStyle,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  snapPoints?: readonly (string | number)[];
  scrollable?: boolean;
  footer?: ReactNode;
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const modalRef = useRef<BottomSheetModal>(null);
  const presentedRef = useRef(false);
  const snapPointsKey = customSnapPoints ? customSnapPoints.join(',') : 'default';
  const snapPoints = useMemo(
    () => [...(customSnapPoints ?? DEFAULT_SNAP_POINTS)],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapPointsKey],
  );

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (open && !presentedRef.current) {
      presentedRef.current = true;
      modalRef.current?.present();
    } else if (!open && presentedRef.current) {
      presentedRef.current = false;
      modalRef.current?.dismiss();
    }
  }, [open]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
        opacity={0.35}
      />
    ),
    [],
  );

  const renderFooter = useCallback(
    (footerProps: BottomSheetFooterProps) =>
      footer ? (
        <BottomSheetFooter {...footerProps}>
          <View
            style={[
              styles.sheetFooter,
              {
                backgroundColor: theme.tokens.colors.background,
                borderTopColor: theme.tokens.colors.border,
                paddingBottom: Math.max(insets.bottom, 12),
              },
            ]}
          >
            {footer}
          </View>
        </BottomSheetFooter>
      ) : null,
    [footer, insets.bottom, theme.tokens.colors.background, theme.tokens.colors.border],
  );

  if (Platform.OS === 'web') {
    const maxSheetHeight = Math.max(320, Math.round(windowHeight * 0.9));
    return (
      <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.webBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View
            style={[
              styles.webSheet,
              {
                maxHeight: maxSheetHeight,
                backgroundColor: theme.tokens.colors.background,
                borderColor: theme.tokens.colors.border,
                borderTopLeftRadius: theme.tokens.radii.lg,
                borderTopRightRadius: theme.tokens.radii.lg,
              },
            ]}
          >
            <View style={[styles.sheetHeader, { borderBottomColor: theme.tokens.colors.border }]}>
              <View style={styles.flex}>
                {title ? <Text variant="title">{title}</Text> : null}
                {subtitle ? (
                  <Text variant="small" tone="secondary">
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              <IconButton
                accessibilityLabel="Close sheet"
                onPress={onClose}
                icon={<X size={18} color={theme.tokens.colors.textSecondary} />}
              />
            </View>
            {scrollable ? (
              <ScrollView
                style={styles.webScroll}
                contentContainerStyle={[styles.sheetBody, contentStyle]}
                keyboardShouldPersistTaps="handled"
              >
                {children}
              </ScrollView>
            ) : (
              <View style={[styles.sheetBody, contentStyle]}>{children}</View>
            )}
            {footer ? (
              <View
                style={[
                  styles.sheetFooter,
                  {
                    backgroundColor: theme.tokens.colors.background,
                    borderTopColor: theme.tokens.colors.border,
                    paddingBottom: Math.max(insets.bottom, 12),
                  },
                ]}
              >
                {footer}
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    );
  }

  const bottomPad = footer ? 96 + insets.bottom : Math.max(insets.bottom, 24);

  return (
    <BottomSheetModal
      ref={modalRef}
      index={0}
      snapPoints={snapPoints}
      enableDynamicSizing={false}
      enablePanDownToClose
      topInset={insets.top}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      onDismiss={() => {
        presentedRef.current = false;
        onClose();
      }}
      backdropComponent={renderBackdrop}
      footerComponent={footer ? renderFooter : undefined}
      backgroundStyle={{
        backgroundColor: theme.tokens.colors.background,
        borderTopLeftRadius: theme.tokens.radii.lg,
        borderTopRightRadius: theme.tokens.radii.lg,
        borderWidth: 1,
        borderColor: theme.tokens.colors.border,
      }}
      handleIndicatorStyle={{
        backgroundColor: theme.tokens.colors.border,
        width: 36,
        height: 4,
      }}
    >
      <InBottomSheetContext.Provider value>
        {title || subtitle ? (
          <View style={[styles.sheetHeader, { borderBottomColor: theme.tokens.colors.border }]}>
            <View style={styles.flex}>
              {title ? <Text variant="title">{title}</Text> : null}
              {subtitle ? (
                <Text variant="small" tone="secondary">
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <IconButton
              accessibilityLabel="Close sheet"
              onPress={onClose}
              icon={<X size={18} color={theme.tokens.colors.textSecondary} />}
            />
          </View>
        ) : null}

        {scrollable ? (
          <BottomSheetScrollView
            style={styles.flex}
            contentContainerStyle={[styles.sheetBody, { paddingBottom: bottomPad }, contentStyle]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </BottomSheetScrollView>
        ) : (
          <BottomSheetView style={[styles.sheetBody, { paddingBottom: bottomPad }, contentStyle]}>
            {children}
          </BottomSheetView>
        )}
      </InBottomSheetContext.Provider>
    </BottomSheetModal>
  );
}

export interface ConfirmSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: 'primary' | 'danger';
  reasonLabel?: string;
  reasonPlaceholder?: string;
  reasonRequired?: boolean;
  initialReason?: string;
  loading?: boolean;
  onConfirm: (reason: string) => void | Promise<void>;
}

export function ConfirmSheet(props: ConfirmSheetProps) {
  if (!props.open) {
    return null;
  }
  return <ConfirmSheetBody key={`${props.title}:${props.initialReason ?? ''}`} {...props} />;
}

function ConfirmSheetBody({
  open,
  onClose,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmVariant = 'primary',
  reasonLabel,
  reasonPlaceholder,
  reasonRequired = false,
  initialReason = '',
  loading = false,
  onConfirm,
}: ConfirmSheetProps) {
  const [reason, setReason] = useState(initialReason);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (reasonLabel && reasonRequired && !reason.trim()) {
      setError('Please enter a reason to continue.');
      return;
    }
    setError(null);
    void onConfirm(reason.trim());
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      snapPoints={reasonLabel ? ['55%', '85%'] : ['42%', '60%']}
      scrollable
      footer={
        <View style={styles.confirmActions}>
          <Button
            title={cancelLabel}
            variant="secondary"
            onPress={onClose}
            style={styles.flex}
            disabled={loading}
          />
          <Button
            title={confirmLabel}
            variant={confirmVariant}
            loading={loading}
            onPress={submit}
            style={styles.flex}
          />
        </View>
      }
    >
      <View style={{ gap: 12 }}>
        <Text variant="body" tone="secondary">
          {message}
        </Text>
        {reasonLabel ? (
          <Input
            label={reasonLabel}
            placeholder={reasonPlaceholder ?? 'Optional reason'}
            value={reason}
            onChangeText={(txt) => {
              setReason(txt);
              if (error) setError(null);
            }}
            error={error}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  webBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 24, 27, 0.35)',
    justifyContent: 'flex-end',
  },
  webSheet: {
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  webScroll: {
    flexShrink: 1,
    flexGrow: 0,
  },
  sheetHeader: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sheetBody: {
    padding: 16,
    gap: 12,
  },
  sheetFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
  },
});
