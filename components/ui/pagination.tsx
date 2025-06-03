import React from 'react';
import { StyleSheet, Text, TextStyle, TouchableOpacity, View, ViewStyle } from 'react-native';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

export const Pagination: React.FC<PaginationProps> = ({ currentPage, totalPages, onPageChange, style, textStyle }) => {
  return (
    <View style={[styles.container, style]}>
      <TouchableOpacity
        onPress={() => onPageChange(currentPage - 1)}
        disabled={currentPage === 1}
        style={[styles.button, currentPage === 1 && styles.disabled]}
      >
        <Text style={[styles.buttonText, textStyle]}>{'<'}</Text>
      </TouchableOpacity>
      <Text style={[styles.pageText, textStyle]}>{`${currentPage} / ${totalPages}`}</Text>
      <TouchableOpacity
        onPress={() => onPageChange(currentPage + 1)}
        disabled={currentPage === totalPages}
        style={[styles.button, currentPage === totalPages && styles.disabled]}
      >
        <Text style={[styles.buttonText, textStyle]}>{'>'}</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  button: {
    padding: 8,
    borderRadius: 4,
    backgroundColor: '#E5E7EB',
    marginHorizontal: 4,
  },
  buttonText: {
    fontSize: 16,
    color: '#0F172A',
  },
  pageText: {
    fontSize: 16,
    marginHorizontal: 8,
  },
  disabled: {
    opacity: 0.5,
  },
});
