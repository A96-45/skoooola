import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

export default function NewUnit() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Create New Unit</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000000',
  },
  text: {
    color: '#ffffff',
    fontSize: 18,
  },
});
