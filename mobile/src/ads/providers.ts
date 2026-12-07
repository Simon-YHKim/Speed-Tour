import type { ComponentType } from 'react';
import type { AdPlacement } from './policy';

// See docs/MONETIZATION.md for the drop-in banner provider.
export const adProviders: { Banner?: ComponentType<{ placement: AdPlacement }> } = {};
