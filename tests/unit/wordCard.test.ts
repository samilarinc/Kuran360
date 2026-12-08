import { markWordCardTap, onAnyTouchEnd, registerOpenWordCard, unregisterWordCard } from '@/utils/wordCard';

jest.useFakeTimers();

describe('word card dismissal', () => {
    it('closes the open card on a tap elsewhere', () => {
        const close = jest.fn();
        registerOpenWordCard(close);
        onAnyTouchEnd();
        jest.runAllTimers();
        expect(close).toHaveBeenCalledTimes(1);
    });

    it('keeps it when the tap was its own word', () => {
        const close = jest.fn();
        registerOpenWordCard(close);
        markWordCardTap();
        onAnyTouchEnd();
        jest.runAllTimers();
        expect(close).not.toHaveBeenCalled();
        // The next tap elsewhere closes it
        onAnyTouchEnd();
        jest.runAllTimers();
        expect(close).toHaveBeenCalledTimes(1);
    });

    it('closes the card of another verse when one opens', () => {
        const a = jest.fn();
        const b = jest.fn();
        registerOpenWordCard(a);
        registerOpenWordCard(b);
        expect(a).toHaveBeenCalledTimes(1);
        unregisterWordCard(b);
    });

    it('a handled tap with no card open does not swallow the next one', () => {
        markWordCardTap();
        onAnyTouchEnd();
        jest.runAllTimers();
        const close = jest.fn();
        registerOpenWordCard(close);
        onAnyTouchEnd();
        jest.runAllTimers();
        expect(close).toHaveBeenCalledTimes(1);
    });
});
