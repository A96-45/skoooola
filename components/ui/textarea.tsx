import React from 'react';
import { StyleSheet, TextInput, TextInputProps } from 'react-native';

export const Textarea: React.FC<TextInputProps> = (props) => {
  return <TextInput multiline style={[styles.textarea, props.style]} {...props} />;
};

const styles = StyleSheet.create({
  textarea: {
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: '#0F172A',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginVertical: 4,
    minHeight: 80,
    textAlignVertical: 'top',
  },
});
