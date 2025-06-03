import React from 'react';
import { StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';

// Minimal placeholder for Table. For complex tables, consider using a library or FlatList/SectionList.

interface TableProps {
  children?: React.ReactNode;
  style?: ViewStyle;
}

export const Table: React.FC<TableProps> = ({ children, style }) => (
  <View style={[styles.table, style]}>{children}</View>
);

interface TableRowProps {
  children?: React.ReactNode;
  style?: ViewStyle;
}

export const TableRow: React.FC<TableRowProps> = ({ children, style }) => (
  <View style={[styles.row, style]}>{children}</View>
);

interface TableCellProps {
  children?: React.ReactNode;
  style?: ViewStyle;
}

export const TableCell: React.FC<TableCellProps> = ({ children, style }) => (
  <View style={[styles.cell, style]}>{children}</View>
);

interface TableTextProps {
  children: string | number;
  style?: TextStyle;
}

export const TableText: React.FC<TableTextProps> = ({ children, style }) => (
  <Text style={style}>{children}</Text>
);

// Usage: <TableCell><TableText>Some text</TableText></TableCell>

const styles = StyleSheet.create({
  table: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  cell: {
    flex: 1,
    padding: 12,
    borderRightWidth: 1,
    borderColor: '#E5E7EB',
    justifyContent: 'center',
  },
});
