import type { BottomTabBarProps } from 'expo-router/tabs';
import { Calculator, Droplets, Factory, Home, Package, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, shadows } from '@/theme';

const ICONS: Record<string, LucideIcon> = {
  index: Home,
  quality: Droplets,
  plants: Factory,
  calc: Calculator,
  stock: Package,
};

const LABELS: Record<string, string> = {
  index: 'Home',
  quality: 'Quality',
  plants: 'Plants',
  calc: 'Calc',
  stock: 'Stock',
};

/** Custom bottom navigation matching the mobile concept: teal pill on the active tab. */
export function AppTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]} testID="app-tab-bar">
      {state.routes.map((route, index) => {
        const options = descriptors[route.key]?.options ?? {};
        const hidden = (options as { href?: string | null }).href === null;
        if (hidden) return null;

        const focused = state.index === index;
        const Icon = ICONS[route.name] ?? Home;
        const label =
          typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : (LABELS[route.name] ?? options.title ?? route.name);

        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        };

        return (
          <Pressable
            key={route.key}
            testID={`tab-${route.name}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: focused }}
            onPress={onPress}
            style={styles.tab}
          >
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <Icon
                size={22}
                color={focused ? colors.brand[700] : colors.ink[500]}
                strokeWidth={focused ? 2.3 : 1.9}
              />
            </View>
            <Text style={[styles.label, focused && styles.labelActive]}>{label}</Text>
            {focused ? <View style={styles.dot} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.ink[200],
    paddingTop: 8,
    ...shadows.card,
  },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  iconWrap: {
    width: 44,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapActive: { backgroundColor: colors.brand[50] },
  label: { fontFamily: fonts.semibold, fontSize: 11, color: colors.ink[500] },
  labelActive: { color: colors.brand[700] },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.brand[600] },
});
