import { forwardRef, useImperativeHandle, useRef } from 'react';
import LottieView from 'lottie-react-native';
import { StyleSheet, View } from 'react-native';
import { withoutWhiteCanvasBackground } from '@/utils/transparent-lottie';
import type { WelcomeCharacterHandle } from './welcome-character.types';

type WelcomeCharacterProps = {
  size?: number;
  autoPlay?: boolean;
  loop?: boolean;
};

const workoutAnimation = withoutWhiteCanvasBackground(
  require('../../assets/animations/workout.json'),
);

export const WelcomeCharacter = forwardRef<WelcomeCharacterHandle, WelcomeCharacterProps>(
  function WelcomeCharacter({ size = 220, autoPlay = false, loop = false }, ref) {
    const animationRef = useRef<LottieView | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        play: () => {
          animationRef.current?.reset();
          animationRef.current?.play();
        },
        pause: () => {
          animationRef.current?.pause();
          animationRef.current?.reset();
        },
      }),
      [],
    );

    return (
      <View style={[styles.container, { width: size, height: size }]}>
        <LottieView
          ref={animationRef}
          source={workoutAnimation}
          autoPlay={autoPlay}
          loop={loop}
          style={StyleSheet.absoluteFill}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    alignSelf: 'center',
    overflow: 'hidden',
  },
});
