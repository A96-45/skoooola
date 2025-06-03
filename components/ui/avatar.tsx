import React from 'react';
import { Image, ImageStyle, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';

interface AvatarProps {
  uri?: string;
  initials?: string;
  size?: number;
  style?: ViewStyle;
  imageStyle?: ImageStyle;
  textStyle?: TextStyle;
}

export const Avatar: React.FC<AvatarProps> = ({ uri, initials, size = 40, style, imageStyle, textStyle }) => {
  return (
    <View style={[styles.container, { width: size, height: size, borderRadius: size / 2 }, style]}>
      {uri ? (
        <Image source={{ uri }} style={[styles.image, { width: size, height: size, borderRadius: size / 2 }, imageStyle]} />
      ) : (
        <View style={[styles.fallback, { width: size, height: size, borderRadius: size / 2 }]}> 
          <Text style={[styles.initials, textStyle]}>{initials || '?'}</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  image: {
    resizeMode: 'cover',
  },
  fallback: {
    backgroundColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
    flex: 1,
  },
  initials: {
    color: '#64748B',
    fontWeight: 'bold',
    fontSize: 18,
  },
});
