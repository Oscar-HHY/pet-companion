import { NativeModules } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { invoke } from './invokeFunction';

import type { Motion } from './companionAvatars';

export interface GeneratePixelPetResult {
  imageUrl: string;
}

/**
 * Generate a 2D pixel-art pet avatar from a source photo.
 * Calls the `generate-pixel-pet` Edge Function so the Seedream API key stays server-side.
 */
export async function generatePixelPet(
  imageUri: string,
  pose: import('./companionAvatars').AvatarSlot,
  petBreed: string = 'pet',
  petFeatures: string = 'cute and fluffy',
): Promise<GeneratePixelPetResult> {
  const imageBase64 = pose === 'groom' || pose === 'stretch' ? await native.sheetReference(imageUri, pose) : await FileSystem.readAsStringAsync(imageUri, {
    encoding: 'base64',
  });

  const data = await invoke<GeneratePixelPetResult>('generate-pixel-pet', { imageBase64, petBreed, petFeatures, pose });
  if (!data?.imageUrl) {
    throw new Error('API 返回数据格式异常：未找到生成的图片 URL');
  }

  return { imageUrl: data.imageUrl };
}

const native = NativeModules.CompanionActivityModule;
export const supportsMotions = !!(native?.sheetReference && native?.checkSheet);
export const generateMotion = (idleUri: string, motion: Motion) => generatePixelPet(idleUri, motion);
export const checkMotion = (uri: string, motion: Motion): Promise<boolean> => native.checkSheet(uri, motion);

export async function generateDuo(idleA: string, idleB: string) {
  const [imageBase64, partnerBase64] = await Promise.all(
    [idleA, idleB].map(uri => native.sheetReference(uri, 'stretch')),
  );
  const result = await invoke<GeneratePixelPetResult>('generate-pixel-pet', { pose: 'duo', imageBase64, partnerBase64 });
  if (!result?.imageUrl) throw new Error('Missing duo image URL');
  return result;
}
