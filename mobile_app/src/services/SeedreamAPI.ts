import * as FileSystem from 'expo-file-system/legacy';
import { invoke } from './invokeFunction';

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
  const imageBase64 = await FileSystem.readAsStringAsync(imageUri, {
    encoding: 'base64',
  });

  const data = await invoke<GeneratePixelPetResult>('generate-pixel-pet', { imageBase64, petBreed, petFeatures, pose });
  if (!data?.imageUrl) {
    throw new Error('API 返回数据格式异常：未找到生成的图片 URL');
  }

  return { imageUrl: data.imageUrl };
}
