import React from 'react';
import { StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';

interface BreadcrumbProps {
  items: string[];
  style?: ViewStyle;
  textStyle?: TextStyle;
  separator?: string;
}

export const Breadcrumb: React.FC<BreadcrumbProps> = ({ items, style, textStyle, separator = '/' }) => {
  return (
    <View style={[styles.container, style]}>
      {items.map((item, idx) => (
        <React.Fragment key={item + idx}>
          <Text style={[styles.text, textStyle]}>{item}</Text>
          {idx < items.length - 1 && <Text style={styles.separator}>{separator}</Text>}
        </React.Fragment>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 4,
  },
  text: {
    color: '#007AFF',
    fontSize: 14,
  },
  separator: {
    color: '#64748B',
    marginHorizontal: 4,
    fontSize: 14,
  },
});
