import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from 'expo-router/ui';
import { usePathname } from 'expo-router';
import { Pressable, View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { MaxContentWidth, Spacing } from '@/constants/theme';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

export default function AppTabs() {
  const { t } = useTranslation();
  const isWelcome = usePathname() === '/';
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      {!isWelcome ? (
        <TabList asChild>
          <CustomTabList>
            <TabTrigger name="home" href="/(tabs)" asChild>
              <TabButton>{t('navigation.home')}</TabButton>
            </TabTrigger>
            <TabTrigger name="explore" href="/(tabs)/explore" asChild>
              <TabButton>{t('navigation.explore')}</TabButton>
            </TabTrigger>
          </CustomTabList>
        </TabList>
      ) : null}
    </Tabs>
  );
}

export function TabButton({ children, isFocused, ...props }: TabTriggerSlotProps) {
  const { ref: ignoredRef, href: ignoredHref, ...pressableProps } = props;
  void ignoredRef;
  void ignoredHref;

  return (
    <Pressable {...pressableProps} style={({ pressed }) => pressed && styles.pressed}>
      <ThemedView
        type={isFocused ? 'backgroundSelected' : 'backgroundElement'}
        style={[styles.tabButtonView, isFocused && styles.tabButtonSelected]}>
        <ThemedText
          type="small"
          themeColor={isFocused ? 'text' : 'textSecondary'}
          style={isFocused && styles.tabButtonTextSelected}>
          {children}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  return (
    <View {...props} style={styles.tabListContainer}>
      <ThemedView type="backgroundElement" style={styles.innerContainer}>
        {props.children}
      </ThemedView>
    </View>
  );
}

const styles = StyleSheet.create({
  tabListContainer: {
    position: 'absolute',
    bottom: 0,
    width: '100%',
    padding: Spacing.three,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  innerContainer: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.five,
    borderRadius: Spacing.five,
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 1,
    gap: Spacing.two,
    maxWidth: MaxContentWidth,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
  },
  pressed: {
    opacity: 0.7,
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
  tabButtonSelected: {
    backgroundColor: '#FF6B35',
  },
  tabButtonTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
