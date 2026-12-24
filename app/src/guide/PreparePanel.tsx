import { useEffect, useRef, useState } from 'react';
import type { Permission } from 'react-native';
import {
  AppState,
  Linking,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { TripReadiness } from '../core/transitCore';
import { tripReadiness } from '../core/transitCore';
import { goBack } from '../state/navigation';
import type { Messages } from '../text/messages';
import { type, useTheme } from '../theme/theme';
import type { IconName } from '../ui/Icon';
import { Icon } from '../ui/Icon';
import { Panel } from '../ui/Panel';
import { StopButton } from '../ui/StopButton';
import { showToast } from '../ui/toast';
import { IconButton, TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';
import type { Course } from './course';
import { beginTrip, hasSeenNotice, rememberNotice } from './guideState';

const { ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION, POST_NOTIFICATIONS } =
  PermissionsAndroid.PERMISSIONS;
const ASKS_NOTIFICATIONS = 33;

export type Issue = keyof Messages['tripIssues'];

export function issuesOf(ready: TripReadiness): Issue[] {
  if (!ready.isAllowed) return ['noLocation'];
  const issues: Issue[] = [];
  if (!ready.isPrecise) issues.push('approximate');
  if (!ready.isLocationOn) issues.push('locationOff');
  if (!ready.canAlert) issues.push('noNotifications');
  return issues;
}

export const canStartAtOnce = () =>
  hasSeenNotice() && issuesOf(tripReadiness()).length === 0;

/** Asks for the permissions and says what will not work without them. */
export function PreparePanel({ course }: { course: Course | null }) {
  const { colors } = useTheme();
  const { messages } = useText();
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const isBusy = useRef(false);
  const hasIssues = issues !== null && issues.length > 0;
  const isBlocked = issues?.includes('noLocation') ?? false;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active' || isBusy.current) return;
      setIssues(known => known && issuesOf(tripReadiness()));
    });
    return () => subscription.remove();
  }, []);

  const start = async () => {
    if (isBusy.current || !course) return;
    isBusy.current = true;
    try {
      const isAccepted = issues !== null && !isBlocked;
      if (!isAccepted) {
        const wanted: Permission[] = [
          ACCESS_FINE_LOCATION,
          ACCESS_COARSE_LOCATION,
        ];
        if (Number(Platform.Version) >= ASKS_NOTIFICATIONS) {
          wanted.push(POST_NOTIFICATIONS);
        }
        await PermissionsAndroid.requestMultiple(wanted);
      }
      const found = issuesOf(tripReadiness());
      const isNew = found.some(issue => !issues?.includes(issue));
      setIssues(found);
      if (found.includes('noLocation') || (isNew && found.length > 0)) return;
      rememberNotice();
      await beginTrip(course);
    } catch {
      showToast(messages.failures.unexpected);
    } finally {
      isBusy.current = false;
    }
  };

  return (
    <Panel
      header={
        <View style={styles.header}>
          <IconButton icon="back" label={messages.back} onPress={goBack} />
          <Text
            accessibilityRole="header"
            style={[type.title, styles.grow, { color: colors.text }]}
          >
            {messages.prepareTitle}
          </Text>
        </View>
      }
      footer={
        <StopButton
          label={
            hasIssues && !isBlocked ? messages.beginAnyway : messages.begin
          }
          onPress={start}
        />
      }
    >
      {!hasIssues && (
        <>
          <Need icon="here" text={messages.prepareLocation} order={0} />
          <Need icon="bell" text={messages.prepareNotifications} order={1} />
        </>
      )}
      <Need icon="eye" text={messages.prepareAttention} order={2} />
      {issues?.map(issue => (
        <Animated.View
          key={issue}
          accessibilityRole="alert"
          entering={FadeInDown.duration(220)}
          style={[styles.issue, { borderColor: colors.stop }]}
        >
          <Text style={[type.strong, { color: colors.text }]}>
            {messages.tripIssues[issue]}
          </Text>
        </Animated.View>
      ))}
      {hasIssues && (
        <TextButton
          label={messages.openSettings}
          onPress={() => Linking.openSettings()}
        />
      )}
    </Panel>
  );
}

type NeedProps = { icon: IconName; text: string; order: number };

function Need({ icon, text, order }: NeedProps) {
  const { colors } = useTheme();
  return (
    <Animated.View
      entering={FadeInDown.duration(240).delay(order * 80)}
      style={styles.need}
    >
      <Icon name={icon} color={colors.structure} size={28} />
      <Text style={[type.body, styles.grow, { color: colors.text }]}>
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', marginLeft: -12 },
  need: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  issue: { borderWidth: 2, borderRadius: 12, padding: 14 },
});
