import { DotLottieReact } from '@lottiefiles/dotlottie-react';
import { View } from 'react-native';
import { withoutWhiteCanvasBackground } from '@/utils/transparent-lottie';

type WelcomeCharacterProps = {
  size?: number;
};

const workoutAnimation = withoutWhiteCanvasBackground(
  require('../../assets/animations/workout.json'),
);

export function WelcomeCharacter({ size = 220 }: WelcomeCharacterProps) {
  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }}>
      <DotLottieReact
        data={JSON.stringify(workoutAnimation)}
        autoplay
        loop
        style={{ width: '100%', height: '100%' }}
      />
    </View>
  );
}
