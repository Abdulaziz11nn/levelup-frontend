import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { DotLottieReact, type DotLottie } from '@lottiefiles/dotlottie-react';
import { View } from 'react-native';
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
    const animationRef = useRef<DotLottie | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [playRequest, setPlayRequest] = useState(0);

    const connectAnimation = useCallback((animation: DotLottie | null) => {
      animationRef.current = animation;
    }, []);

    useEffect(() => {
      const animation = animationRef.current;
      if (playRequest === 0 || !animation) {
        return;
      }
      animation.setLoop(true);
      animation.setFrame(0);
      animation.play();
    }, [playRequest]);

    useImperativeHandle(
      ref,
      () => ({
        play: () => {
          setIsPlaying(true);
          setPlayRequest((current) => current + 1);
        },
        pause: () => {
          setIsPlaying(false);
          const animation = animationRef.current;
          if (!animation) {
            return;
          }
          animation.setLoop(loop);
          animation.pause();
          animation.setFrame(0);
        },
      }),
      [loop],
    );

    return (
      <View style={{ width: size, height: size, alignSelf: 'center' }}>
        <DotLottieReact
          data={JSON.stringify(workoutAnimation)}
          autoplay={autoPlay}
          loop={loop || isPlaying}
          dotLottieRefCallback={connectAnimation}
          style={{ width: '100%', height: '100%' }}
        />
      </View>
    );
  },
);
