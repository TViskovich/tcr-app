import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CHAT } from '@/components/conversation/conversation-theme';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { ROOM_MESSAGE_MAX_LENGTH } from '@/lib/cachebooth-room-messages';

const CONTROL_SIZE = 44;
const FIELD_PADDING_X = 16;
const FONT_SIZE = 16;
const LINE_HEIGHT = 21;
const INPUT_PADDING_Y = 11;
// One line tall to start; grows to about five lines, then scrolls.
const INPUT_MIN_HEIGHT = LINE_HEIGHT + INPUT_PADDING_Y * 2;
const INPUT_MAX_HEIGHT = 120;

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  bottomPadding: number;
  // The field can't be edited (a send is in flight or unresolved).
  locked?: boolean;
  // Send can't be pressed yet (cooldown), though typing continues.
  sendBlocked?: boolean;
};

// Room message composer, styled like the DM composer: a reserved + for
// attachments, a growing multiline input, and Send (disabled while the
// draft is empty or whitespace). Return inserts a line break; Send sends.
// The + is a visual placeholder (not a button) until attachments exist.
export function RoomComposer({ value, onChangeText, onSend, placeholder, bottomPadding, locked, sendBlocked }: Props) {
  const canSend = value.trim().length > 0 && !locked && !sendBlocked;
  // The input's height comes from an invisible copy of the draft (same font,
  // line height and width) rather than the input's own content-size events,
  // which iOS stops sending once the input scrolls. So the box grows and
  // shrinks with the text (including after Send clears it), and only past
  // INPUT_MAX_HEIGHT does it stop growing and scroll instead.
  const [textHeight, setTextHeight] = useState(LINE_HEIGHT);
  const contentHeight = textHeight + INPUT_PADDING_Y * 2;
  const capped = contentHeight > INPUT_MAX_HEIGHT;
  const inputHeight = Math.min(Math.max(contentHeight, INPUT_MIN_HEIGHT), INPUT_MAX_HEIGHT);

  return (
    <View style={[styles.outer, { paddingBottom: bottomPadding }]}>
      <View style={styles.capsule}>
        <View style={styles.attach} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <IconSymbol name="plus" size={20} color={PV2.textSecondary} />
        </View>

        <View style={styles.field}>
          <Text
            style={styles.measure}
            onLayout={(e) => setTextHeight(e.nativeEvent.layout.height)}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            {/* A trailing line break still takes a line in the input. */}
            {value.endsWith('\n') || value.length === 0 ? `${value} ` : value}
          </Text>
          <TextInput
            style={[styles.input, locked && styles.inputLocked, { height: inputHeight }]}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={PV2.textTertiary}
            selectionColor={CHAT.accent}
            multiline
            editable={!locked}
            scrollEnabled={capped}
            textAlignVertical="top"
            maxLength={ROOM_MESSAGE_MAX_LENGTH}
            accessibilityLabel={placeholder}
          />
        </View>

        <Pressable
          onPress={onSend}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled: !canSend }}
          style={({ pressed }) => [styles.send, !canSend && styles.sendDisabled, pressed && styles.sendPressed]}>
          <IconSymbol name="paperplane.fill" size={19} color={canSend ? CHAT.onAccent : PV2.textTertiary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  capsule: {
    flexDirection: 'row',
    // Buttons stay at the bottom as the input grows.
    alignItems: 'flex-end',
    gap: 8,
    padding: 7,
    borderRadius: 29,
    backgroundColor: CHAT.glassBg,
    borderWidth: 1,
    borderColor: CHAT.glassBorder,
    borderTopColor: CHAT.accentBorder,
  },
  attach: {
    width: CONTROL_SIZE,
    height: CONTROL_SIZE,
    borderRadius: CONTROL_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CHAT.controlBg,
    borderWidth: 1,
    borderColor: CHAT.controlBorder,
  },
  field: {
    flex: 1,
    minHeight: CONTROL_SIZE,
    justifyContent: 'center',
    borderRadius: CONTROL_SIZE / 2,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1,
    borderColor: CHAT.controlBorder,
    paddingHorizontal: FIELD_PADDING_X,
  },
  input: {
    fontSize: FONT_SIZE,
    lineHeight: LINE_HEIGHT,
    color: PV2.textPrimary,
    paddingTop: INPUT_PADDING_Y,
    paddingBottom: INPUT_PADDING_Y,
  },
  inputLocked: {
    opacity: 0.5,
  },
  measure: {
    position: 'absolute',
    left: FIELD_PADDING_X,
    right: FIELD_PADDING_X,
    top: 0,
    opacity: 0,
    fontSize: FONT_SIZE,
    lineHeight: LINE_HEIGHT,
  },
  send: {
    width: CONTROL_SIZE,
    height: CONTROL_SIZE,
    borderRadius: CONTROL_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CHAT.accent,
  },
  sendDisabled: {
    backgroundColor: CHAT.sendDisabledBg,
  },
  sendPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
});
