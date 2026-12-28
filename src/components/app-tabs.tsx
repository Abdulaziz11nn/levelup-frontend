import { NativeTabs } from 'expo-router/native-tabs';
import { usePathname } from 'expo-router';
import { useColorScheme } from 'react-native';
import { useTranslation } from 'react-i18next';

import { FitnessColors } from '@/constants/fitness';
import { Colors } from '@/constants/theme';

export default function AppTabs() {
  const scheme = useColorScheme();
  const { t } = useTranslation();
  const isWelcome = usePathname() === '/';
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <NativeTabs
      hidden={isWelcome}
      backgroundColor={colors.background}
      indicatorColor={FitnessColors.orange}
      labelStyle={{ selected: { color: FitnessColors.orange } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t('navigation.home')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/home.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="explore">
        <NativeTabs.Trigger.Label>{t('navigation.explore')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/explore.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
