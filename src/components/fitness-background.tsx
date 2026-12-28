import type { ReactNode } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import type { StyleProp, ViewStyle } from 'react-native';

type FitnessBackgroundProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

const backgroundColors = ['#FFFFFF', '#E0F2FE'] as const;

export function FitnessBackground({ children, style }: FitnessBackgroundProps) {
  return (
    <LinearGradient
      colors={backgroundColors}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={style}
    >
      {children}
    </LinearGradient>
  );
}
