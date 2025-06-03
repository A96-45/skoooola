import React from 'react';
import Animated, {
    FadeIn,
    FadeOut
} from 'react-native-reanimated';

interface MotionViewProps {
  children: React.ReactNode;
  delay?: number;
  style?: any;
}

export const MotionView: React.FC<MotionViewProps> = ({
  children,
  delay = 0,
  style,
}) => {
  return (
    <Animated.View
      entering={FadeIn.delay(delay).springify()}
      exiting={FadeOut}
      style={style}
    >
      {children}
    </Animated.View>
  );
};
