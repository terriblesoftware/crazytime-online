/**
 * Picking up a rule card on the rules wall: a press that barely moves is a click; past a few
 * pixels the card lifts and follows the pointer until it is let go over a drop target (the card
 * reader or the shredder) or anywhere else. Pure: the UI feeds pointer events and acts on the
 * outcome; the server still decides whether a rule can be removed.
 */
export type CardSource = "rack" | "reader";
export type DropTarget = "reader" | "shredder" | null;

export type CardDragState =
  | { readonly kind: "idle" }
  | {
      readonly kind: "pressed";
      readonly id: number;
      readonly from: CardSource;
      readonly startX: number;
      readonly startY: number;
      /** where in the card it was grabbed (px from its top left), so it does not jump */
      readonly grabX: number;
      readonly grabY: number;
    }
  | {
      readonly kind: "dragging";
      readonly id: number;
      readonly from: CardSource;
      readonly x: number;
      readonly y: number;
      readonly grabX: number;
      readonly grabY: number;
      readonly over: DropTarget;
    };

export type CardDragEvent =
  | {
      readonly type: "down";
      readonly id: number;
      readonly from: CardSource;
      readonly x: number;
      readonly y: number;
      readonly grabX: number;
      readonly grabY: number;
    }
  | { readonly type: "move"; readonly x: number; readonly y: number; readonly over: DropTarget }
  | { readonly type: "up"; readonly over: DropTarget }
  | { readonly type: "cancel" };

export type CardDragOutcome =
  | { readonly kind: "click"; readonly id: number; readonly from: CardSource }
  | { readonly kind: "drop"; readonly id: number; readonly from: CardSource; readonly target: DropTarget };

export const DRAG_IDLE: CardDragState = { kind: "idle" };
/** how far (px) a press may wander and still count as a click */
export const DRAG_SLOP = 5;

export function cardDragStep(
  state: CardDragState,
  event: CardDragEvent,
): { state: CardDragState; outcome?: CardDragOutcome } {
  switch (event.type) {
    case "down":
      return {
        state: {
          kind: "pressed",
          id: event.id,
          from: event.from,
          startX: event.x,
          startY: event.y,
          grabX: event.grabX,
          grabY: event.grabY,
        },
      };
    case "move":
      switch (state.kind) {
        case "idle":
          return { state };
        case "pressed":
          if (Math.hypot(event.x - state.startX, event.y - state.startY) < DRAG_SLOP) return { state };
          return {
            state: {
              kind: "dragging",
              id: state.id,
              from: state.from,
              x: event.x,
              y: event.y,
              grabX: state.grabX,
              grabY: state.grabY,
              over: event.over,
            },
          };
        case "dragging":
          return { state: { ...state, x: event.x, y: event.y, over: event.over } };
      }
      break;
    case "up":
      switch (state.kind) {
        case "idle":
          return { state };
        case "pressed":
          return { state: DRAG_IDLE, outcome: { kind: "click", id: state.id, from: state.from } };
        case "dragging":
          return {
            state: DRAG_IDLE,
            outcome: { kind: "drop", id: state.id, from: state.from, target: event.over },
          };
      }
      break;
    case "cancel":
      return { state: DRAG_IDLE };
  }
  return { state };
}
