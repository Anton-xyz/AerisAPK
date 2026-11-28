import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import {
  createStudioLighting,
  DEFAULT_STUDIO_LIGHTING,
  type StudioLightingOptions,
} from '@/three/studioLightingCore';

export interface StudioLightingProps {
  options?: StudioLightingOptions;
}

export function StudioLighting({ options = DEFAULT_STUDIO_LIGHTING }: StudioLightingProps) {
  const { scene, gl, invalidate } = useThree();

  useEffect(() => {
    const rig = createStudioLighting(scene, gl, options);
    invalidate();
    return () => {
      rig.dispose();
    };
  }, [scene, gl, options, invalidate]);

  return null;
}
