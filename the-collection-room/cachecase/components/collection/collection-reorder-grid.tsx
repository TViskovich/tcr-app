import { type ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { type AccessibilityActionEvent, StyleSheet, View } from 'react-native';

import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import {
  edgeAutoScrollDirection,
  gridCellOrigin,
  type GridGeometry,
  gridHeight,
  gridTargetPosition,
  moveOrderId,
  sameOrder,
} from '@/lib/grid-reorder';

// Collection Items "Reorder Items" mode — the folder's own 3-column grid
// (same cells, gaps and thumbnails) with drag-and-drop arranging. Long-press
// lifts a card; it follows the finger across rows and columns while the
// others spring out of the way; release settles it and hands the new order
// back ONCE. The caller holds that order as a draft and saves it on Done.
//
// Same feel as Share Item's drag grid (components/share/share-card-drag-
// grid.tsx) and Profile's sortable list (components/profile-v2/sortable-
// list.tsx) — lift delay, scale, spring, haptics, "a cancelled touch puts the
// order back" — plus that list's edge auto-scroll, which the share grid (a
// short, fixed-height composer) never needed. Separate rather than a change
// to the shared grid, so neither of those screens is touched.
//
// Everything per-frame runs on the UI thread: the order lives in a shared
// value, cards position themselves from it, and React only hears about the
// result on release (plus haptics and the auto-scroll loop). Shared values
// are never read during render. Cards render whatever the caller passes —
// this component never loads or signs an image of its own.

const LIFT_DELAY_MS = 220;
const LIFT_SCALE = 1.06;
const SETTLE_SPRING = { damping: 20, stiffness: 220, mass: 0.7 };
// Cards other than the lifted one fade back slightly while dragging.
const RESTING_OPACITY_WHILE_DRAGGING = 0.82;
// How close (pt) to the visible area's top/bottom edge auto-scroll starts,
// and how far it scrolls per frame (~60fps → ~540pt/s).
const EDGE_ZONE = 72;
const AUTO_SCROLL_STEP = 9;
const noop = () => {};

function hapticLift() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(noop);
}
function hapticStep() {
  Haptics.selectionAsync().catch(noop);
}
function hapticDrop() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(noop);
}

export type ReorderGridAutoScroll = {
  // Scrolls the screen's list by dy (clamped to its range) and returns how
  // far it actually moved.
  scrollBy: (dy: number) => number;
  // The visible content area's top and bottom edges in window coordinates
  // (below the pinned header, above the floating tab bar). Read as a drag
  // starts.
  getEdges: () => { top: number; bottom: number };
};

type Props<T extends { id: string }> = {
  // In the current (draft) order.
  items: T[];
  geometry: GridGeometry;
  // False while the order is saving — nothing lifts.
  enabled: boolean;
  // The full new order of ids, once per drop that changed it.
  onReorder: (orderedIds: string[]) => void;
  // True while a card is lifted, false on release — lets the screen pause
  // its own scrolling. Called twice per drag, never per frame.
  onDragActiveChange?: (active: boolean) => void;
  autoScroll?: ReorderGridAutoScroll;
  renderItem: (item: T, index: number) => ReactNode;
  accessibilityLabelFor?: (item: T, index: number) => string;
  testIDFor?: (item: T) => string;
};

export function CollectionReorderGrid<T extends { id: string }>({
  items,
  geometry,
  enabled,
  onReorder,
  onDragActiveChange = noop,
  autoScroll,
  renderItem,
  accessibilityLabelFor,
  testIDFor,
}: Props<T>) {
  const idsKey = items.map((i) => i.id).join(',');
  const ids = useMemo(() => (idsKey ? idsKey.split(',') : []), [idsKey]);

  const order = useSharedValue<string[]>(ids);
  const activeId = useSharedValue<string | null>(null);
  // Total auto-scroll during the current drag (reset as each drag starts).
  const scrollOffset = useSharedValue(0);
  const edgeTop = useSharedValue(0);
  const edgeBottom = useSharedValue(Number.MAX_SAFE_INTEGER);
  const autoDirection = useSharedValue(0);

  // The caller's order changed (a drop it applied, a failed save it rolled
  // back, or items added/removed underneath): adopt it. After a drop it
  // already equals what's shown, so nothing moves.
  useEffect(() => {
    if (activeId.get() === null) order.set(ids);
  }, [ids, order, activeId]);

  // ── Edge auto-scroll loop (JS: it drives the screen's list) ──────────────
  const frameRef = useRef<number | null>(null);
  const autoScrollRef = useRef(autoScroll);
  useEffect(() => {
    autoScrollRef.current = autoScroll;
  });
  const setAutoScrollDirection = useCallback(
    (direction: number) => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      if (direction === 0 || !autoScrollRef.current) return;
      const tick = () => {
        const moved = autoScrollRef.current?.scrollBy(direction * AUTO_SCROLL_STEP) ?? 0;
        if (moved !== 0) scrollOffset.set(scrollOffset.get() + moved);
        frameRef.current = requestAnimationFrame(tick);
      };
      frameRef.current = requestAnimationFrame(tick);
    },
    [scrollOffset],
  );
  useEffect(() => () => setAutoScrollDirection(0), [setAutoScrollDirection]);

  const dragStarted = useCallback(() => {
    const edges = autoScrollRef.current?.getEdges();
    if (edges) {
      edgeTop.set(edges.top);
      edgeBottom.set(edges.bottom);
    }
    hapticLift();
    onDragActiveChange(true);
  }, [edgeTop, edgeBottom, onDragActiveChange]);

  const dragEnded = useCallback(() => {
    setAutoScrollDirection(0);
    onDragActiveChange(false);
  }, [setAutoScrollDirection, onDragActiveChange]);

  const handleDrop = useCallback(
    (nextOrder: string[], startOrder: string[]) => {
      hapticDrop();
      if (sameOrder(nextOrder, startOrder)) return;
      onReorder(nextOrder);
    },
    [onReorder],
  );

  // Screen-reader alternative to dragging: move one place earlier/later.
  const moveByOne = useCallback(
    (id: string, direction: -1 | 1) => {
      const from = ids.indexOf(id);
      if (from < 0) return;
      const next = moveOrderId(ids, id, from + direction);
      if (next !== ids) onReorder(next);
    },
    [ids, onReorder],
  );

  return (
    <View style={{ height: gridHeight(items.length, geometry) }}>
      {items.map((item, index) => (
        <DraggableCell
          key={item.id}
          id={item.id}
          index={index}
          count={items.length}
          order={order}
          activeId={activeId}
          scrollOffset={scrollOffset}
          edgeTop={edgeTop}
          edgeBottom={edgeBottom}
          autoDirection={autoDirection}
          geometry={geometry}
          enabled={enabled}
          onDragStarted={dragStarted}
          onDragEnded={dragEnded}
          onAutoScrollDirection={setAutoScrollDirection}
          onDrop={handleDrop}
          onMoveByOne={moveByOne}
          accessibilityLabel={accessibilityLabelFor?.(item, index)}
          testID={testIDFor?.(item)}>
          {renderItem(item, index)}
        </DraggableCell>
      ))}
    </View>
  );
}

function DraggableCell({
  id,
  index,
  count,
  order,
  activeId,
  scrollOffset,
  edgeTop,
  edgeBottom,
  autoDirection,
  geometry,
  enabled,
  onDragStarted,
  onDragEnded,
  onAutoScrollDirection,
  onDrop,
  onMoveByOne,
  accessibilityLabel,
  testID,
  children,
}: {
  id: string;
  index: number;
  count: number;
  order: SharedValue<string[]>;
  activeId: SharedValue<string | null>;
  scrollOffset: SharedValue<number>;
  edgeTop: SharedValue<number>;
  edgeBottom: SharedValue<number>;
  autoDirection: SharedValue<number>;
  geometry: GridGeometry;
  enabled: boolean;
  onDragStarted: () => void;
  onDragEnded: () => void;
  onAutoScrollDirection: (direction: number) => void;
  onDrop: (nextOrder: string[], startOrder: string[]) => void;
  onMoveByOne: (id: string, direction: -1 | 1) => void;
  accessibilityLabel?: string;
  testID?: string;
  children: ReactNode;
}) {
  // Mount position from props, never from `order` (no shared-value reads in
  // render). They agree at mount; later moves come from the reaction below
  // (cells are keyed by id, so a reorder doesn't remount them).
  const initial = gridCellOrigin(index, geometry);
  const posX = useSharedValue(initial.x);
  const posY = useSharedValue(initial.y);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const translationX = useSharedValue(0);
  const translationY = useSharedValue(0);
  const startOrder = useSharedValue<string[]>([]);

  // Moves this (lifted) card's id to the cell its centre is over.
  const reorderTo = (x: number, y: number) => {
    'worklet';
    const current = order.get();
    const next = moveOrderId(current, id, gridTargetPosition(x, y, geometry, count));
    if (next === current) return;
    order.set(next);
    scheduleOnRN(hapticStep);
  };

  // Slide to this card's cell whenever the order moves it — the "others make
  // room" animation. The lifted card follows the finger instead.
  useAnimatedReaction(
    () => order.get().indexOf(id),
    (position, previous) => {
      if (position < 0 || position === previous || activeId.get() === id) return;
      const target = gridCellOrigin(position, geometry);
      posX.set(withSpring(target.x, SETTLE_SPRING));
      posY.set(withSpring(target.y, SETTLE_SPRING));
    },
    [geometry],
  );

  // Geometry changed (rotation / a new window width): snap into place.
  useEffect(() => {
    const target = gridCellOrigin(index, geometry);
    posX.set(target.x);
    posY.set(target.y);
    // Only on geometry changes — index changes are animated by the reaction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometry]);

  // Auto-scroll moved the list under a still finger: keep the lifted card
  // under the finger and keep reordering.
  useAnimatedReaction(
    () => scrollOffset.get(),
    (offset, previous) => {
      if (offset === previous || activeId.get() !== id) return;
      const x = startX.get() + translationX.get();
      const y = startY.get() + translationY.get() + offset;
      dragX.set(x);
      dragY.set(y);
      reorderTo(x, y);
    },
  );

  const pan = Gesture.Pan()
    .enabled(enabled)
    // Long-press first, so a swipe that starts on a card scrolls the page
    // instead of moving anything.
    .activateAfterLongPress(LIFT_DELAY_MS)
    .onStart(() => {
      activeId.set(id);
      startOrder.set(order.get());
      scrollOffset.set(0);
      translationX.set(0);
      translationY.set(0);
      startX.set(posX.get());
      startY.set(posY.get());
      dragX.set(posX.get());
      dragY.set(posY.get());
      scheduleOnRN(onDragStarted);
    })
    .onUpdate((e) => {
      if (activeId.get() !== id) return;
      translationX.set(e.translationX);
      translationY.set(e.translationY);
      const x = startX.get() + e.translationX;
      const y = startY.get() + e.translationY + scrollOffset.get();
      dragX.set(x);
      dragY.set(y);
      reorderTo(x, y);
      const direction = edgeAutoScrollDirection(e.absoluteY, edgeTop.get(), edgeBottom.get(), EDGE_ZONE);
      if (direction !== autoDirection.get()) {
        autoDirection.set(direction);
        scheduleOnRN(onAutoScrollDirection, direction);
      }
    })
    .onFinalize((_e, success) => {
      if (activeId.get() !== id) return; // released before it lifted
      autoDirection.set(0);
      // Interrupted (e.g. the system cancelled the touch): put the order
      // back as it was before this drag; report nothing.
      if (!success) order.set(startOrder.get());
      const target = gridCellOrigin(Math.max(0, order.get().indexOf(id)), geometry);
      posX.set(dragX.get());
      posY.set(dragY.get());
      posX.set(withSpring(target.x, SETTLE_SPRING));
      posY.set(withSpring(target.y, SETTLE_SPRING));
      activeId.set(null);
      scheduleOnRN(onDragEnded);
      if (success) scheduleOnRN(onDrop, order.get(), startOrder.get());
    });

  const style = useAnimatedStyle(() => {
    const active = activeId.get();
    const lifted = active === id;
    return {
      zIndex: lifted ? 10 : 0,
      opacity: withTiming(active !== null && !lifted ? RESTING_OPACITY_WHILE_DRAGGING : 1, { duration: 150 }),
      shadowOpacity: withTiming(lifted ? 0.5 : 0, { duration: 150 }),
      transform: [
        { translateX: lifted ? dragX.get() : posX.get() },
        { translateY: lifted ? dragY.get() : posY.get() },
        { scale: withSpring(lifted ? LIFT_SCALE : 1, SETTLE_SPRING) },
      ],
    };
  });
  // Accent outline on the lifted card only.
  const outlineStyle = useAnimatedStyle(() => ({
    opacity: withTiming(activeId.get() === id ? 1 : 0, { duration: 120 }),
  }));

  function handleAccessibilityAction(e: AccessibilityActionEvent) {
    if (!enabled) return;
    if (e.nativeEvent.actionName === 'moveEarlier') onMoveByOne(id, -1);
    if (e.nativeEvent.actionName === 'moveLater') onMoveByOne(id, 1);
  }

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        testID={testID}
        style={[styles.cell, styles.liftShadow, { width: geometry.cellWidth, height: geometry.cellHeight }, style]}
        accessible
        accessibilityLabel={accessibilityLabel}
        accessibilityHint="Long press and drag to reorder"
        accessibilityActions={[
          { name: 'moveEarlier', label: 'Move earlier' },
          { name: 'moveLater', label: 'Move later' },
        ]}
        onAccessibilityAction={handleAccessibilityAction}>
        {children}
        <Animated.View pointerEvents="none" style={[styles.liftOutline, outlineStyle]} />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  cell: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  liftShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 16,
    shadowOpacity: 0,
  },
  liftOutline: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderColor: PV2.actionPrimary,
  },
});
