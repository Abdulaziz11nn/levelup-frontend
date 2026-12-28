import { useEffect, useRef } from 'react';
import LottieView from 'lottie-react-native';
import { StyleSheet, View } from 'react-native';
import { withoutWhiteCanvasBackground } from '@/utils/transparent-lottie';

type WelcomeCharacterProps = {
  size?: number;
  isAnimating?: boolean;
};

const workoutAnimation = withoutWhiteCanvasBackground(
  require('../../assets/animations/workout.json'),
);

export function WelcomeCharacter({
  size = 220,
  isAnimating = true,
}: WelcomeCharacterProps) {
  const animationRef = useRef<LottieView | null>(null);

  useEffect(() => {
    if (!isAnimating) {
      animationRef.current?.pause();
      animationRef.current?.reset();
    }
  }, [isAnimating]);

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <LottieView
        ref={animationRef}
        source={workoutAnimation}
        autoPlay={isAnimating}
        loop={isAnimating}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'center',
    overflow: 'hidden',
  },
});
