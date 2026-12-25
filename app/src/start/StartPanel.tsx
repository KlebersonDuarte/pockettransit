import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';
import {
  favorites,
  savePlace,
  togglePlace,
  toggleTrip,
} from '../favorites/favorites';
import { UpdateRow } from '../city/UpdateRow';
import type { Spot } from '../state/navigation';
import { guide, isRunning } from '../guide/guideState';
import { chooseSpot, go, openGuide, planBetween } from '../state/navigation';
import { type, useTheme } from '../theme/theme';
import { Icon } from '../ui/Icon';
import { Panel } from '../ui/Panel';
import { Row } from '../ui/Row';
import { IconButton, TextButton, Touch } from '../ui/Touch';
import { useLayout } from '../ui/useLayout';
import { useText } from '../ui/useText';

export function StartPanel() {
  const { colors } = useTheme();
  const { messages } = useText();
  const saved = favorites.use();
  const running = guide.use();
  const [isEditing, setIsEditing] = useState(false);
  const canEdit =
    saved.home || saved.work || saved.places.length || saved.trips.length;
  const editing = isEditing && Boolean(canEdit);

  const remove = (name: string, onPress: () => void) =>
    editing && (
      <IconButton
        icon="close"
        label={messages.remove(name)}
        onPress={onPress}
      />
    );

  return (
    <Panel
      hasRail
      header={
        <Touch
          onPress={() => go({ name: 'search', field: 'to' })}
          style={[
            styles.question,
            {
              backgroundColor: colors.background,
              borderColor: colors.structure,
            },
          ]}
        >
          <Icon name="search" color={colors.structure} size={28} />
          <Text style={[type.question, styles.grow, { color: colors.text }]}>
            {messages.whereTo}
          </Text>
        </Touch>
      }
    >
      {isRunning(running) ? (
        <Row
          icon="bus"
          title={messages.tripRunning}
          detail={messages.tripTo(running!.course.destination.name)}
          onPress={openGuide}
        />
      ) : (
        <UpdateRow />
      )}
      <View style={styles.anchors}>
        <Anchor field="home" spot={saved.home} isEditing={editing} />
        <Anchor field="work" spot={saved.work} isEditing={editing} />
      </View>
      {saved.trips.map(trip => (
        <Animated.View
          key={JSON.stringify(trip)}
          layout={LinearTransition.duration(220)}
          exiting={FadeOut.duration(140)}
        >
          <Row
            icon="star"
            title={trip.from.name}
            detail={messages.tripTo(trip.to.name)}
            onPress={() => planBetween(trip.from, trip.to)}
            end={remove(`${trip.from.name}, ${trip.to.name}`, () =>
              toggleTrip(trip),
            )}
          />
        </Animated.View>
      ))}
      {saved.places.map(place => (
        <Animated.View
          key={JSON.stringify(place)}
          layout={LinearTransition.duration(220)}
          exiting={FadeOut.duration(140)}
        >
          <Row
            icon="star"
            title={place.name}
            onPress={() => chooseSpot('to', place)}
            end={remove(place.name, () => togglePlace(place))}
          />
        </Animated.View>
      ))}
      {canEdit ? (
        <View style={styles.edit}>
          <TextButton
            label={editing ? messages.done : messages.edit}
            onPress={() => setIsEditing(!editing)}
          />
        </View>
      ) : (
        <Text style={[type.body, { color: colors.quiet }]}>
          {messages.tapStops}
        </Text>
      )}
    </Panel>
  );
}

type AnchorProps = {
  field: 'home' | 'work';
  spot: Spot | null;
  isEditing: boolean;
};

function Anchor({ field, spot, isEditing }: AnchorProps) {
  const { colors } = useTheme();
  const { messages } = useText();
  const { fontScale } = useLayout();
  const name = messages[field];
  const add = field === 'home' ? messages.addHome : messages.addWork;
  const press = () => {
    if (!spot) go({ name: 'search', field });
    else if (isEditing) savePlace(field, null);
    else chooseSpot('to', spot);
  };
  return (
    <View style={[styles.anchorSpace, { flexBasis: 140 * fontScale }]}>
      <Touch
        onPress={press}
        accessibilityLabel={
          spot
            ? isEditing
              ? messages.remove(name)
              : `${name}, ${spot.name}`
            : add
        }
        style={[
          styles.anchor,
          { borderColor: colors.line },
          !spot && styles.empty,
        ]}
      >
        <Icon
          name={spot && isEditing ? 'close' : field}
          color={colors.structure}
        />
        <View style={styles.grow}>
          <Text style={[type.strong, { color: colors.text }]}>
            {spot ? name : add}
          </Text>
          {spot && (
            <Text
              numberOfLines={1}
              style={[type.small, { color: colors.quiet }]}
            >
              {spot.name}
            </Text>
          )}
        </View>
      </Touch>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  question: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 2.5,
    overflow: 'hidden',
  },
  anchors: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  anchorSpace: { flexGrow: 1 },
  anchor: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  empty: { borderStyle: 'dashed' },
  edit: { alignSelf: 'flex-start' },
});
