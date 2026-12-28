import LottieView from 'lottie-react-native';
import { StyleSheet, View } from 'react-native';

type WelcomeCharacterProps = {
  size?: number;
};

const workoutAnimation = require('../../assets/animations/workout.json');

export function WelcomeCharacter({ size = 220 }: WelcomeCharacterProps) {
  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <LottieView
        source={workoutAnimation}
        autoPlay
        loop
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
