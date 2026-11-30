import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { KolomlyIcon } from '../brand/KolomlyIcon';

export interface ScreenLoaderProps {
  spinnerSize?: number;
  iconSize?: number;
  strokeWidth?: number;
  color?: string;
  style?: ViewStyle;
  testID?: string;
}

export const ScreenLoader: React.FC<ScreenLoaderProps> = ({
  spinnerSize = 100,
  iconSize = 50,
  strokeWidth = 5.5,
  color = '#ECB12D',
  style,
  testID = 'splash-loader',
}) => {
  const spinAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 1000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [spinAnim]);

  const spinInterpolate = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const radius = 42;
  const circumference = 2 * Math.PI * radius; // ~263.89
  const dashoffset = circumference * 0.68; // ~32% visible arc

  return (
    <View testID={testID} style={[styles.container, style]}>
      {/* Rotating Circular Thick Arc */}
      <Animated.View
        style={[
          styles.spinner,
          {
            width: spinnerSize,
            height: spinnerSize,
            transform: [{ rotate: spinInterpolate }],
          },
        ]}
      >
        <Svg width={spinnerSize} height={spinnerSize} viewBox="0 0 100 100">
          {/* Background Track */}
          <Circle
            cx="50"
            cy="50"
            r={radius}
            stroke={color}
            strokeWidth={strokeWidth}
            opacity={0.15}
            fill="none"
          />
          {/* Thick Round Arc */}
          <Circle
            cx="50"
            cy="50"
            r={radius}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${circumference}`}
            strokeDashoffset={dashoffset}
            opacity={1}
            fill="none"
          />
        </Svg>
      </Animated.View>

      {/* Big K Logo Centered Horizontally & Vertically */}
      <View style={styles.iconCenter} pointerEvents="none">
        <KolomlyIcon size={iconSize} color={color} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  spinner: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconCenter: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default ScreenLoader;
