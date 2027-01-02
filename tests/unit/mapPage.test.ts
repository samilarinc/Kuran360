import { parse } from 'acorn';
import { createLookingAt } from '@/components/LeafletMap/lookingAt';
import { mapPage } from '@/components/LeafletMap/page';
import type { MapFit } from '@/components/LeafletMap/types';
import engine from '@/components/LeafletMap/engine.json';

const mecca = { point: { lat: 21.42, lng: 39.82 }, zoom: 15 }, medina = { point: { lat: 24.46, lng: 39.61 }, zoom: 17 };
const fit: MapFit = { points: [mecca.point, medina.point], maxZoom: 17, turn: 1 };

test('the map page runs in the browser of an Android phone that was never updated', () => {
    const color = '#000000';
    const html = mapPage(engine, {
        center: mecca.point, zoom: 15, picking: false, dark: false, lang: 'tr',
        colors: { primary: color, accent: color, background: color, surface: color, text: color, border: color },
    });
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, script]) => script);
    expect(scripts).toHaveLength(3);
    scripts.forEach(script => parse(script, { ecmaVersion: 2015 }));
    // What was missing then has to be there before the libraries start
    const old: any = { Object: { keys: Object.keys } };
    old.window = old;
    // eslint-disable-next-line no-new-func
    new Function('window', 'Object', scripts[0])(old, old.Object);
    expect(old.globalThis).toBe(old);
    expect(old.Object.entries({ a: 1 })).toEqual([['a', 1]]);
    const controller = new old.AbortController();
    expect(() => controller.signal.throwIfAborted()).not.toThrow();
    controller.abort();
    expect(() => controller.signal.throwIfAborted()).toThrow('Aborted');
});

describe('what a page that loads late or again is told', () => {
    it('nothing when it opened at the right place', () => {
        expect(createLookingAt().onLoad(mecca)).toBeNull();
        expect(createLookingAt().onLoad(mecca, fit)).toEqual({ type: 'fit', fit });
    });

    it('the place asked for before it was there', () => {
        const looking = createLookingAt();
        looking.asked('center', false);
        expect(looking.onLoad(medina)).toEqual({ type: 'center', ...medina });
        looking.asked('center', false);
        looking.asked('fit', false);
        expect(looking.onLoad(medina, fit)).toEqual({ type: 'fit', fit });
    });

    it('where the page before it stood', () => {
        const looking = createLookingAt();
        looking.onLoad(mecca, fit);
        looking.asked('center', true);
        looking.moved(medina);
        expect(looking.onLoad(mecca, fit)).toEqual({ type: 'center', ...medina });
    });
});
