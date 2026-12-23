import {
  Text as RNText,
  type StyleProp,
  type TextProps as RNTextProps,
  type TextStyle,
} from 'react-native';
import { useAppTheme } from '@/lib/theme';

export type TextVariant =
  'caption' | 'small' | 'body' | 'bodyStrong' | 'title' | 'heading' | 'display';

export type TextTone =
  | 'primary'
  | 'secondary'
  | 'muted'
  | 'accent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'locked'
  | 'onSolid';

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  tone?: TextTone;
  tabular?: boolean;
  align?: 'left' | 'center' | 'right';
  style?: StyleProp<TextStyle>;
}

export function Text({
  variant = 'body',
  tone = 'primary',
  tabular = false,
  align,
  style,
  maxFontSizeMultiplier = 1.3,
  ...props
}: TextProps) {
  const theme = useAppTheme();
  const typeStyle = theme.tokens.typography[variant];

  const colorMap: Record<TextTone, string> = {
    primary: theme.tokens.colors.textPrimary,
    secondary: theme.tokens.colors.textSecondary,
    muted: theme.tokens.colors.textMuted,
    accent: theme.tokens.colors.accent.text,
    success: theme.tokens.colors.success.text,
    warning: theme.tokens.colors.warning.text,
    danger: theme.tokens.colors.danger.text,
    info: theme.tokens.colors.info.text,
    locked: theme.tokens.colors.locked.text,
    onSolid: theme.tokens.colors.accent.onSolid,
  };

  return (
    <RNText
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      {...props}
      style={[
        {
          fontFamily: typeStyle.fontFamily,
          fontSize: typeStyle.fontSize,
          lineHeight: typeStyle.lineHeight,
          fontWeight: typeStyle.fontWeight,
          letterSpacing: typeStyle.letterSpacing,
          color: colorMap[tone],
        },
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        align ? { textAlign: align } : null,
        style,
      ]}
    />
  );
}
