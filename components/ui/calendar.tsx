import DateTimePicker from '@react-native-community/datetimepicker';
import React, { useState } from 'react';
import { Button, Platform, StyleSheet, View } from 'react-native';

interface CalendarProps {
  value?: Date;
  onChange?: (date: Date) => void;
  style?: any;
}

export const Calendar: React.FC<CalendarProps> = ({ value, onChange, style }) => {
  const [show, setShow] = useState(false);
  const [date, setDate] = useState(value || new Date());

  const handleChange = (_event: any, selectedDate?: Date) => {
    setShow(Platform.OS === 'ios');
    if (selectedDate) {
      setDate(selectedDate);
      onChange?.(selectedDate);
    }
  };

  return (
    <View style={style}>
      <Button title={date.toDateString()} onPress={() => setShow(true)} />
      {show && (
        <DateTimePicker
          value={date}
          mode="date"
          display="default"
          onChange={handleChange}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({});
