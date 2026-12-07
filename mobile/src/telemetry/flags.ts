import Constants from 'expo-constants';

const extra = Constants.expoConfig?.extra?.monetization;

export const monetization = {
  ads: extra?.ads === true,
  analytics: extra?.analytics === true,
  clarity: extra?.clarity === true,
  clarityProjectId: typeof extra?.clarityProjectId === 'string' ? extra.clarityProjectId : undefined,
};
