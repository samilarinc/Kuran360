/**
 * The one open word-translation card on a touch screen (Verse's inline Arabic words). A tap anywhere else closes it:
 * the app root calls onAnyTouchEnd for every touch, and a tap the card's own word or chip handled keeps it.
 */
type Close = () => void;

let closeOpen: Close | null = null;
let tapHandled = false;

/** A card opened: the one open before it, in another verse, closes */
export const registerOpenWordCard = (close: Close) => {
    if (closeOpen && closeOpen !== close) closeOpen();
    closeOpen = close;
};

export const unregisterWordCard = (close: Close) => {
    if (closeOpen === close) closeOpen = null;
};

/** Called from a word's or the card's own press handler, so the same tap doesn't close what it opened */
export const markWordCardTap = () => {
    tapHandled = true;
};

/** From the app root's onTouchEnd; deferred so the touched element's onPress runs first */
export const onAnyTouchEnd = () => {
    setTimeout(() => {
        if (closeOpen && !tapHandled) {
            closeOpen?.();
            closeOpen = null;
        }
        tapHandled = false;
    }, 0);
};
