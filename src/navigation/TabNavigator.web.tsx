import { memo } from 'react';
import { GravityTabNavigator } from './tabs/GravityTabNavigator';

/**
 * Web TabNavigator — only includes Gravity (no ELO screens that use native-only deps)
 */
export const TabNavigator = memo(() => {
  return <GravityTabNavigator />;
});

TabNavigator.displayName = 'TabNavigator';
