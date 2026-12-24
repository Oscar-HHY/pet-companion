import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabaseClient';
import { getPets, PetProfile } from './PetDatabaseService';
import { migrateAvatars } from './companionAvatars';
import { syncPetWidget } from './petWidget';

interface State {
  userId: string | null;
  pets: PetProfile[];
  selectedPet: PetProfile | null;
  loaded: boolean;
  selectionLocked: boolean;
}
let state: State = { userId: null, pets: [], selectedPet: null, loaded: false, selectionLocked: false };
let epoch = 0;
let authGeneration = 0;
const selectionLocks = new Set<symbol>();
const listeners = new Set<() => void>();
function publish(next: State) {
  state = next;
  listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const usePets = () => useSyncExternalStore(subscribe, () => state);
export function lockPetSelection() {
  const token = Symbol();
  selectionLocks.add(token);
  publish({ ...state, selectionLocked: true });
  return () => {
    if (selectionLocks.delete(token)) publish({ ...state, selectionLocked: selectionLocks.size > 0 });
  };
}
export async function refreshPets() {
  const { userId } = state;
  if (!userId) return;
  const generation = ++epoch;
  const [pets, saved] = await Promise.all([getPets(userId), AsyncStorage.getItem('selected_pet_' + userId)]);
  if (generation !== epoch) return;
  const main = pets.find(p => p.user_id === userId);
  if (main) await migrateAvatars(userId, main.id).catch(console.warn);
  if (generation !== epoch) return;
  const selectedPet = pets.find(p => p.id === (state.selectedPet?.id ?? saved)) ?? main ?? pets[0] ?? null;
  publish({ ...state, userId, pets, selectedPet, loaded: true });
}
export async function selectPet(id: string) {
  const selectedPet = state.pets.find(p => p.id === id);
  if (state.selectionLocked || !selectedPet || !state.userId) return;
  const key = 'selected_pet_' + state.userId;
  publish({ ...state, selectedPet });
  await AsyncStorage.setItem(key, id);
  void syncPetWidget();
}
supabase.auth.onAuthStateChange((event, session) => {
  const userId = session?.user.id ?? null;
  if (userId === state.userId && (userId || state.loaded || event !== 'INITIAL_SESSION')) return;
  const generation = ++authGeneration;
  selectionLocks.clear();
  epoch++;
  publish({ userId, pets: [], selectedPet: null, loaded: !userId, selectionLocked: false });
  const load = async () => {
    if (generation !== authGeneration) return;
    if (!state.loaded) await refreshPets().catch(console.warn);
    if (generation !== authGeneration) return;
    if (state.loaded) void syncPetWidget().catch(console.warn);
    else setTimeout(load, 5000);
  };
  if (userId) setTimeout(load, 0);
});
