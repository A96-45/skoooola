import React, { useState } from 'react';
import { StyleSheet, Text, TextStyle, TouchableOpacity, View, ViewStyle } from 'react-native';

interface AccordionProps {
  title: string;
  children?: React.ReactNode;
  style?: ViewStyle;
  titleStyle?: TextStyle;
  contentStyle?: ViewStyle;
}

export const Accordion: React.FC<AccordionProps> = ({ title, children, style, titleStyle, contentStyle }) => {
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.container, style]}>
      <TouchableOpacity onPress={() => setOpen(!open)} style={styles.header}>
        <Text style={[styles.title, titleStyle]}>{title}</Text>
        <Text style={styles.chevron}>{open ? '▲' : '▼'}</Text>
      </TouchableOpacity>
      {open && <View style={[styles.content, contentStyle]}>{children}</View>}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginVertical: 8,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#F1F5F9',
  },
  title: {
    fontWeight: 'bold',
    fontSize: 16,
  },
  chevron: {
    fontSize: 16,
    color: '#64748B',
  },
  content: {
    padding: 16,
    backgroundColor: '#fff',
  },
});
