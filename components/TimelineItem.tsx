import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

interface TimelineItemProps {
  text: string;
  time: string;
  status: 'upcoming' | 'past' | 'urgent';
}

const TimelineItem: React.FC<TimelineItemProps> = ({ text, time, status }) => {
  const getStatusColor = () => {
    switch (status) {
      case 'urgent': return '#ff5555';
      case 'past': return '#9ca3af';
      default: return '#00ffd0';
    }
  };

  const getStatusBg = () => {
    switch (status) {
      case 'urgent': return '#ff555520';
      case 'past': return '#9ca3af20';
      default: return '#00ffd020';
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.statusDot, { backgroundColor: getStatusColor() }]} />
      <View style={styles.textContainer}>
        <Text style={styles.text}>{text}</Text>
      </View>
      <View style={[styles.timeContainer, { borderColor: getStatusColor(), backgroundColor: getStatusBg() }]}> 
        <Ionicons name="time-outline" size={14} color={getStatusColor()} />
        <Text style={[styles.time, { color: getStatusColor() }]}>{time}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#18181b',
    marginBottom: 4,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  textContainer: {
    flex: 1,
  },
  text: {
    fontWeight: '500',
    color: '#fff',
    fontSize: 16,
  },
  timeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 8,
  },
  time: {
    fontSize: 12,
    marginLeft: 4,
  },
});

export default TimelineItem;
