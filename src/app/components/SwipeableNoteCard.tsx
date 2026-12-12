import React, { useEffect, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { PurchaseNote } from "../../storage/types.ts";
import {
  computeSwipeTargetOffset,
  SWIPE_ACTION_WIDTH,
} from "../deletePreference.ts";
import { colors, radii } from "../theme.ts";
import { NoteCard } from "./NoteCard.tsx";

export interface SwipeableNoteCardProps {
  note: PurchaseNote;
  categoryNameById: ReadonlyMap<string, string>;
  isOpen: boolean;
  isDeleting?: boolean;
  onOpen: (noteId: string) => void;
  onClose: () => void;
  onPress: (note: PurchaseNote) => void;
  onDeletePress: (note: PurchaseNote) => void;
}

export function SwipeableNoteCard({
  note,
  categoryNameById,
  isOpen,
  isDeleting = false,
  onOpen,
  onClose,
  onPress,
  onDeletePress,
}: SwipeableNoteCardProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const isOpenRef = useRef(isOpen);
  const isDeletingRef = useRef(isDeleting);
  const noteIdRef = useRef(note.id);
  const onOpenRef = useRef(onOpen);
  const onCloseRef = useRef(onClose);

  isOpenRef.current = isOpen;
  isDeletingRef.current = isDeleting;
  noteIdRef.current = note.id;
  onOpenRef.current = onOpen;
  onCloseRef.current = onClose;

  useEffect(() => {
    Animated.spring(translateX, {
      toValue: isOpen ? -SWIPE_ACTION_WIDTH : 0,
      useNativeDriver: true,
      bounciness: 0,
      speed: 20,
    }).start();
  }, [isOpen, translateX]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gestureState) => {
          if (isDeletingRef.current) {
            return false;
          }
          const absDx = Math.abs(gestureState.dx);
          const absDy = Math.abs(gestureState.dy);
          if (absDx < 8 || absDx <= absDy * 1.3) {
            return false;
          }
          return gestureState.dx < 0 || isOpenRef.current;
        },
        onPanResponderGrant: () => {
          translateX.stopAnimation();
        },
        onPanResponderMove: (_evt, gestureState) => {
          const base = isOpenRef.current ? -SWIPE_ACTION_WIDTH : 0;
          const clamped = Math.max(
            -SWIPE_ACTION_WIDTH - 12,
            Math.min(0, base + gestureState.dx)
          );
          translateX.setValue(clamped);
        },
        onPanResponderRelease: (_evt, gestureState) => {
          const target = computeSwipeTargetOffset(
            gestureState.dx,
            gestureState.vx,
            isOpenRef.current,
            SWIPE_ACTION_WIDTH
          );
          if (target < 0) {
            if (!isOpenRef.current) {
              onOpenRef.current(noteIdRef.current);
            } else {
              Animated.spring(translateX, {
                toValue: -SWIPE_ACTION_WIDTH,
                useNativeDriver: true,
                bounciness: 0,
                speed: 20,
              }).start();
            }
          } else {
            if (isOpenRef.current) {
              onCloseRef.current();
            } else {
              Animated.spring(translateX, {
                toValue: 0,
                useNativeDriver: true,
                bounciness: 0,
                speed: 20,
              }).start();
            }
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, {
            toValue: isOpenRef.current ? -SWIPE_ACTION_WIDTH : 0,
            useNativeDriver: true,
            bounciness: 0,
            speed: 20,
          }).start();
        },
      }),
    [translateX]
  );

  return (
    <View style={styles.wrapper}>
      <View
        style={styles.actionBackdrop}
        pointerEvents={isOpen ? "auto" : "none"}
      >
        <Pressable
          style={styles.deleteAction}
          disabled={isDeleting}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${note.store ?? "entry"}`}
          onPress={() => onDeletePress(note)}
        >
          {isDeleting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <TrashIcon />
              <Text style={styles.deleteActionText}>Delete</Text>
            </>
          )}
        </Pressable>
      </View>

      <Animated.View
        style={{ transform: [{ translateX }] }}
        {...panResponder.panHandlers}
      >
        <NoteCard
          note={note}
          categoryNameById={categoryNameById}
          onPress={(pressedNote) => {
            if (isOpenRef.current) {
              onCloseRef.current();
              return;
            }
            onPress(pressedNote);
          }}
        />
      </Animated.View>
    </View>
  );
}

function TrashIcon() {
  return (
    <View style={styles.trashIcon}>
      <View style={styles.trashHandle} />
      <View style={styles.trashLid} />
      <View style={styles.trashBody}>
        <View style={styles.trashBar} />
        <View style={styles.trashBar} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "relative",
    overflow: "hidden",
    borderRadius: radii.md,
  },
  actionBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: "row",
    justifyContent: "flex-end",
    backgroundColor: colors.danger,
    borderRadius: radii.md,
  },
  deleteAction: {
    width: SWIPE_ACTION_WIDTH,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  deleteActionText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  trashIcon: {
    width: 18,
    height: 20,
    alignItems: "center",
  },
  trashHandle: {
    width: 8,
    height: 3,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    borderWidth: 1.8,
    borderBottomWidth: 0,
    borderColor: "#FFFFFF",
  },
  trashLid: {
    width: 18,
    height: 2,
    borderRadius: 1,
    backgroundColor: "#FFFFFF",
    marginBottom: 1.5,
  },
  trashBody: {
    width: 14,
    height: 13,
    borderBottomLeftRadius: 2.5,
    borderBottomRightRadius: 2.5,
    borderWidth: 1.8,
    borderTopWidth: 0,
    borderColor: "#FFFFFF",
    flexDirection: "row",
    justifyContent: "space-evenly",
    alignItems: "center",
    paddingVertical: 2,
  },
  trashBar: {
    width: 1.5,
    height: 7,
    borderRadius: 1,
    backgroundColor: "#FFFFFF",
  },
});
