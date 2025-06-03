import { useColorScheme } from '@/hooks/useColorScheme';
import { BlurView } from 'expo-blur';
import { StyleSheet, View, ViewProps } from 'react-native';

interface GlassBackgroundProps extends ViewProps {
  intensity?: number;
  tint?: 'light' | 'dark' | 'default';
  overlay?: number; // opacity of the overlay color (0-1)
}

export function GlassBackground({
  children,
  style,
  intensity = 50,
  tint,
  overlay = 0.1,
  ...props
}: GlassBackgroundProps) {
  const colorScheme = useColorScheme();
  const defaultTint = colorScheme ?? 'light';

  return (
    <View style={[styles.container, style]} {...props}>
      <BlurView 
        intensity={intensity}
        tint={tint ?? defaultTint}
        style={StyleSheet.absoluteFill}
      />
      <View 
        style={[
          StyleSheet.absoluteFill,
          { 
            backgroundColor: defaultTint === 'dark' ? '#000' : '#fff',
            opacity: overlay
          }
        ]} 
      />
      <View style={styles.content}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    borderRadius: 16,
  },
  content: {
    zIndex: 1,
  },
}); 