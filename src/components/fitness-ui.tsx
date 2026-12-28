import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { FitnessColors } from '@/constants/fitness';

type FitnessCardProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function FitnessCard({ children, style }: FitnessCardProps) {
  return <View style={[styles.card, style]}>{children}</View>;
}

type GradientButtonProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
};

const gradientStops = ['#FF6B35', '#F46B50', '#D96977', '#AA5DB0', '#7659D2', '#2563EB'];

export function GradientButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  accessibilityLabel,
}: GradientButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.gradientButton,
        pressed && !disabled && styles.gradientButtonPressed,
        disabled && styles.gradientButtonDisabled,
      ]}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={styles.gradientSegments}>
          {gradientStops.map((color) => (
            <View key={color} style={[styles.gradientSegment, { backgroundColor: color }]} />
          ))}
        </View>
      </View>
      <View style={styles.gradientButtonContent} pointerEvents="none">
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.gradientButtonText}>{label}</Text>
        )}
      </View>
    </Pressable>
  );
}

export function ProgressBar({ progress, color }: { progress: number; color: string }) {
  const clampedProgress = Math.max(0, Math.min(1, progress));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clampedProgress * 100) }}
      style={styles.progressTrack}
    >
      <View
        style={[
          styles.progressFill,
          { width: `${clampedProgress * 100}%`, backgroundColor: color },
        ]}
      />
    </View>
  );
}

export function ProgressRing({
  progress,
  size = 118,
  children,
}: {
  progress: number;
  size?: number;
  children: ReactNode;
}) {
  const clampedProgress = Math.max(0, Math.min(1, progress));
  const dotCount = 12;
  const activeDots = Math.round(clampedProgress * dotCount);
  const dotSize = Math.max(5, Math.round(size * 0.06));
  const radius = size / 2 - dotSize / 2;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clampedProgress * 100) }}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      {Array.from({ length: dotCount }, (_value, index) => {
        const angle = ((index * 360) / dotCount - 90) * (Math.PI / 180);
        return (
          <View
            key={index}
            style={{
              position: 'absolute',
              left: size / 2 + Math.cos(angle) * radius - dotSize / 2,
              top: size / 2 + Math.sin(angle) * radius - dotSize / 2,
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: index < activeDots ? '#FFFFFF' : 'rgba(255,255,255,0.3)',
            }}
          />
        );
      })}
      <View style={styles.progressRingContent}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: FitnessColors.card,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: FitnessColors.border,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.055,
    shadowRadius: 16,
    elevation: 3,
  },
  gradientButton: {
    minHeight: 52,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'stretch',
    justifyContent: 'center',
  },
  gradientButtonPressed: {
    transform: [{ scale: 0.985 }],
    opacity: 0.92,
  },
  gradientButtonDisabled: {
    opacity: 0.6,
  },
  gradientSegment: {
    flex: 1,
  },
  gradientSegments: {
    flex: 1,
    flexDirection: 'row',
  },
  gradientButtonContent: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradientButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  progressTrack: {
    height: 9,
    backgroundColor: '#E9EDF3',
    borderRadius: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 8,
  },
  progressRingContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
