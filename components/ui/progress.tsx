import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';

interface ProgressProps {
  value: number;
  max?: number;
  style?: ViewStyle;
  barStyle?: ViewStyle;
}

export const Progress: React.FC<ProgressProps> = ({ value, max = 100, style, barStyle }) => {
  const percent = Math.max(0, Math.min(1, value / max));
  return (
    <View style={[styles.container, style]}>
      <View style={[styles.bar, { width: `${percent * 100}%` }, barStyle]} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 8,
    backgroundColor: '#E5E7EB',
    borderRadius: 4,
    overflow: 'hidden',
    width: '100%',
  },
  bar: {
    height: '100%',
    backgroundColor: '#007AFF',
    borderRadius: 4,
  },
});
