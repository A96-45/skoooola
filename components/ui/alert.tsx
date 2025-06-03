import React from 'react';
import { StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';

export type AlertVariant = 'default' | 'destructive';

interface AlertProps {
  title?: string;
  description?: string;
  variant?: AlertVariant;
  style?: ViewStyle;
  titleStyle?: TextStyle;
  descriptionStyle?: TextStyle;
  children?: React.ReactNode;
}

const variantStyles: Record<AlertVariant, ViewStyle> = {
  default: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
  },
  destructive: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
};

const titleVariantStyles: Record<AlertVariant, TextStyle> = {
  default: { color: '#0F172A' },
  destructive: { color: '#B91C1C' },
};

const descriptionVariantStyles: Record<AlertVariant, TextStyle> = {
  default: { color: '#334155' },
  destructive: { color: '#991B1B' },
};

export const Alert: React.FC<AlertProps> = ({
  title,
  description,
  variant = 'default',
  style,
  titleStyle,
  descriptionStyle,
  children,
}) => {
  return (
    <View style={[styles.container, variantStyles[variant], style]}>
      {title ? (
        <Text style={[styles.title, titleVariantStyles[variant], titleStyle]}>{title}</Text>
      ) : null}
      {description ? (
        <Text style={[styles.description, descriptionVariantStyles[variant], descriptionStyle]}>{description}</Text>
      ) : null}
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 16,
    marginVertical: 8,
  },
  title: {
    fontWeight: 'bold',
    fontSize: 16,
    marginBottom: 4,
  },
  description: {
    fontSize: 14,
  },
});
