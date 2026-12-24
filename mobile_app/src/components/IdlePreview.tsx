import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';

const idleSequence = [0, 2, 0, 2, 0, 1, 0, 1, 3, 3];

export function IdlePreview({ uri, size, animate = false }: { uri: string; size: number; animate?: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!animate) return;
    const timer = setInterval(() => setStep(index => (index + 1) % idleSequence.length), 1000);
    return () => clearInterval(timer);
  }, [animate]);
  const frame = idleSequence[step];
  return (
    <View style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden' }}>
      <Image source={{ uri }} style={{ position: 'absolute', width: size * 2, height: size * 2,
        left: -(frame % 2) * size, top: -Math.floor(frame / 2) * size }} />
    </View>
  );
}
