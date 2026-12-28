import { useCallback, useEffect, useRef } from 'react';
import { DotLottieReact, type DotLottie } from '@lottiefiles/dotlottie-react';
import { View } from 'react-native';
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
  const animationRef = useRef<DotLottie | null>(null);
  const isAnimatingRef = useRef(isAnimating);

  const connectAnimation = useCallback((animation: DotLottie | null) => {
    animationRef.current = animation;
    if (!animation) {
      return;
    }

    animation.setLoop(isAnimatingRef.current);
    if (isAnimatingRef.current) {
      animation.play();
    } else {
      animation.stop();
    }
  }, []);

  useEffect(() => {
    isAnimatingRef.current = isAnimating;
    const animation = animationRef.current;
    if (!animation) {
      return;
    }

    animation.setLoop(isAnimating);
    if (isAnimating) {
      animation.play();
    } else {
      animation.stop();
    }
  }, [isAnimating]);

  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }}>
      <DotLottieReact
        data={JSON.stringify(workoutAnimation)}
        autoplay={false}
        loop={isAnimating}
        dotLottieRefCallback={connectAnimation}
        style={{ width: '100%', height: '100%' }}
      />
    </View>
  );
}
