import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';

interface SeparatorProps {
  orientation?: 'horizontal' | 'vertical';
  style?: ViewStyle;
}

export const Separator: React.FC<SeparatorProps> = ({ orientation = 'horizontal', style }) => {
  return (
    <View
      style={[
        orientation === 'horizontal' ? styles.horizontal : styles.vertical,
        style,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  horizontal: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E7EB',
    width: '100%',
    marginVertical: 8,
  },
  vertical: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E7EB',
    height: '100%',
    marginHorizontal: 8,
  },
});
