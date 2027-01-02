import type { TFunction } from 'i18next';
import { nameIn } from '@/utils/mapPlaces';
import type { RouteStep, TravelMode } from '@/utils/routing';

const SKY = ['north', 'northEast', 'east', 'southEast', 'south', 'southWest', 'west', 'northWest'] as const;

/** An Arabic name would turn the order of the words around it: keep its direction to itself */
const isolated = (name: string): string => (/[\u0590-\u08ff]/.test(name) ? `\u2068${name}\u2069` : name);
const upper = (text: string, language: string) => text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
const lower = (text: string, language: string) => text.charAt(0).toLocaleLowerCase(language) + text.slice(1);

/** One instruction of a route as a sentence, in the app's language */
export const stepText = (step: RouteStep, mode: TravelMode, t: TFunction, language: string): string => {
    const text = (key: string, values?: Record<string, unknown>): string => t(`umrahMap.steps.${key}`, values ?? {});
    const known = step.name && nameIn(step.name, language);
    const name = known && isolated(known);
    const turning = step.direction && step.direction !== 'straight' ? text(`turn.${step.direction}`) : '';
    /** "Turn left and go up the stairs" */
    const withTurn = (action: string) => (turning ? text('both', { turn: turning, action: lower(action, language) }) : action);
    switch (step.kind) {
        case 'start': {
            const towards = text(`towards.${SKY[Math.round((step.heading ?? 0) / 45) % 8]}`);
            return upper(text(`${name && !step.beside ? 'startOn' : 'start'}.${mode}`, { name, towards }), language);
        }
        case 'arrive':
            return text('arrive');
        case 'roundabout':
            return text(name ? 'roundaboutOnto' : 'roundabout', { exit: step.exit ?? 1, name });
        case 'steps':
        case 'escalator':
            return withTurn(text(`${step.kind}.${step.up === undefined ? 'unknown' : step.up ? 'up' : 'down'}`));
        case 'square':
            return withTurn(text('square'));
        default: {
            const direction = step.direction ?? 'straight';
            if (step.kind === 'continue' || (step.kind === 'turn' && direction === 'straight')) return name ? text('continueOn', { name }) : text('turn.straight');
            const action = text(`${step.kind === 'keep' ? 'keep' : 'turn'}.${direction}`);
            if (step.tunnel) return text('intoTunnel', { action });
            return name ? text('onto', { action, name }) : action;
        }
    }
};

/** "17 dk", "1 sa 5 dk" */
export const durationText = (seconds: number, t: TFunction): string => {
    const minutes = Math.max(1, Math.round(seconds / 60));
    return minutes < 60
        ? t('umrahMap.minutes', { minutes })
        : t('umrahMap.hours', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
};
