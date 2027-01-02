import type { MapPoint, MapTint } from './types';

const DARKENED = 'invert(1) hue-rotate(180deg) brightness(.8) saturate(.45)';
/** Over OpenStreetMap's pictures; a downloaded map has colors of its own for the dark themes and takes only the paper */
const PICTURE_TINTS: Record<MapTint, string> = { antique: 'sepia(.45) saturate(.75) brightness(1.03)', night: DARKENED };
const AGED = 'sepia(.25) saturate(.85)';

/** What the libraries of the page use and older browsers lack (the last of it came with Chrome 100), in words those understand */
const OLD_BROWSERS = `window.globalThis=window.globalThis||window;
if(!Object.entries)Object.entries=function(o){return Object.keys(o).map(function(k){return [k,o[k]];});};
(function(){function check(){if(this.aborted){var e=new Error('Aborted');e.name='AbortError';throw e;}}
if(!window.AbortController)window.AbortController=function(){var s={aborted:false,throwIfAborted:check,addEventListener:function(){},removeEventListener:function(){}};this.signal=s;this.abort=function(){s.aborted=true;};};
else if(!AbortSignal.prototype.throwIfAborted)AbortSignal.prototype.throwIfAborted=check;})();`;

/** The theme colors the page is drawn in */
export interface MapColors {
    primary: string;
    accent: string;
    /** Behind the tiles, so tiles still loading show the page color rather than white squares */
    background: string;
    /** Labels and the attribution: the card surface, its text and border */
    surface: string;
    text: string;
    border: string;
}

export interface MapPageOptions {
    center: MapPoint;
    zoom: number;
    picking: boolean;
    colors: MapColors;
    dark: boolean;
    tint?: MapTint;
    lang: string;
}

/** The map's document around the script built from scripts/map-page; useMapPage puts the two together */
export const mapPage = ({ script, css }: { script: string; css: string }, { picking, tint, colors, ...rest }: MapPageOptions) => `<!DOCTYPE html><html lang="${rest.lang}"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>${css}
html,body,#m{margin:0;height:100%;width:100%;background:${colors.background}}
.leaflet-container{background:${colors.background}}
.leaflet-tile{background:${colors.background}}
.leaflet-tooltip{background:${colors.surface};color:${colors.text};border-color:${colors.border}}
.leaflet-tooltip-top:before{border-top-color:${colors.border}}
.leaflet-container .leaflet-control-attribution{background:${colors.surface}cc;color:${colors.text}}
.leaflet-container .leaflet-control-attribution a{color:${colors.text};text-decoration:underline}
${tint ? `.pictures{filter:${PICTURE_TINTS[tint]}}` : ''}
${tint === 'antique' ? `.drawn{filter:${AGED}}` : ''}
.leaflet-tooltip.sel{font-weight:700;border-color:${colors.accent}}
.pin{position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-30px 0 0 -11px;z-index:1000;pointer-events:none}
.pin:before{content:'';position:absolute;inset:0;background:${colors.accent};border:3px solid #fff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,.35)}
.pin:after{content:'';position:absolute;left:9px;top:30px;width:4px;height:4px;border-radius:2px;background:rgba(0,0,0,.4)}
</style>
</head><body><div id="m"></div>${picking ? '<div class="pin"></div>' : ''}
<script>${OLD_BROWSERS}</script>
<script>window.__map=${JSON.stringify({ ...rest, tint, colors })};</script>
<script>${script}</script></body></html>`;
