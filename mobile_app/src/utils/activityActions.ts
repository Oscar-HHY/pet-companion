export const activityActions = (t: (key: string) => string) => [
    { type: 'feed', label: t('pet_feed'), icon: 'restaurant', color: '#f59e0b' },
    { type: 'clean', label: t('pet_clean'), icon: 'cleaning-services', color: '#10b981' },
    { type: 'walk', label: t('pet_walk'), icon: 'directions-walk', color: '#3b82f6' },
    { type: 'bath', label: t('pet_bath'), icon: 'bathtub', color: '#8b5cf6' },
    { type: 'play', label: t('pet_play'), icon: 'toys', color: '#ec4899' },
  ] as const;
