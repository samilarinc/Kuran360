import type { MapPoint, MapTint } from './types';

const TINTS: Record<MapTint, string> = {
    antique: 'sepia(.45) saturate(.75) brightness(1.03)',
    night: 'invert(1) hue-rotate(180deg) brightness(.8) saturate(.45)',
};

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

/** Leaflet with OpenStreetMap tiles, driven through window.__receive (or posted commands) and answering through send() */
export const mapPage = (
    center: MapPoint,
    zoom: number,
    picking: boolean,
    colors: MapColors,
    tint?: MapTint,
) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="anonymous">
<style>
html,body,#m{margin:0;height:100%;width:100%;background:${colors.background}}
.leaflet-container{background:${colors.background}}
.leaflet-tile{background:${colors.background}}
.leaflet-tooltip{background:${colors.surface};color:${colors.text};border-color:${colors.border}}
.leaflet-tooltip-top:before{border-top-color:${colors.border}}
.leaflet-container .leaflet-control-attribution{background:${colors.surface}cc;color:${colors.text}}
.leaflet-container .leaflet-control-attribution a{color:${colors.primary}}
${tint ? `.leaflet-tile-pane{filter:${TINTS[tint]}}` : ''}
.leaflet-tooltip.sel{font-weight:700;border-color:${colors.accent}}
.pin{position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-30px 0 0 -11px;z-index:1000;pointer-events:none}
.pin:before{content:'';position:absolute;inset:0;background:${colors.accent};border:3px solid #fff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,.35)}
.pin:after{content:'';position:absolute;left:9px;top:30px;width:4px;height:4px;border-radius:2px;background:rgba(0,0,0,.4)}
</style>
</head><body><div id="m"></div>${picking ? '<div class="pin"></div>' : ''}
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin="anonymous"></script>
<script>
// Vector layers are only CSS-scaled while a fly is under way, so markers balloon and shrink back at the end: redraw them each frame instead
L.SVG.include({_onZoom:function(){this._reset();}});
function send(m){var s=JSON.stringify(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else window.parent.postMessage({leafletMap:s},'*');}
var map=L.map('m',{zoomControl:false,fadeAnimation:false}).setView([${center.lat},${center.lng}],${zoom});
// The "Leaflet" prefix is a courtesy (BSD-2 asks for none); the OpenStreetMap credit stays, as its ODbL requires
map.attributionControl.setPrefix(false);
L.tileLayer('https://kuran360.com/tiles/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}).addTo(map);
// Labels are written by users and Leaflet reads a string as HTML: hand it a text node instead
function label(t){var s=document.createElement('span');s.textContent=t;return s;}
var layer=L.layerGroup().addTo(map),me=null,line=null,trail=null,trailPts=[],grow=0;
map.on('moveend',function(){var c=map.getCenter();send({type:'move',lat:c.lat,lng:c.lng});});
window.__receive=function(m){
  if(m.type==='markers'){layer.clearLayers();
    m.markers.slice().sort(function(a,b){return (a.selected?2:a.dim?0:1)-(b.selected?2:b.dim?0:1);}).forEach(function(k){
    var c=L.circleMarker([k.lat,k.lng],{radius:k.selected?12:k.dim?6:10,color:'#fff',weight:k.dim?2:3,
      fillColor:k.selected?'${colors.accent}':'${colors.primary}',fillOpacity:k.dim?.45:1,opacity:k.dim?.6:1})
      .bindTooltip(label(k.label),{direction:'top',offset:[0,-8],permanent:!!k.selected,className:k.selected?'sel':''})
      .on('click',function(){send({type:'marker',id:k.id});}).addTo(layer);});}
  if(m.type==='path'){if(line){map.removeLayer(line);line=null;}
    if(m.points.length>1)line=L.polyline(m.points.map(function(p){return [p.lat,p.lng];}),{color:'${colors.accent}',weight:3,dashArray:'6 8',opacity:.9}).addTo(map);}
  if(m.type==='trail'){cancelAnimationFrame(grow);
    var pts=m.points.map(function(p){return [p.lat,p.lng];}),n=pts.length;
    // One point more than before, on the same way: draw the new leg growing out of the last place
    var extends_=n===trailPts.length+1&&trailPts.every(function(p,i){return p[0]===pts[i][0]&&p[1]===pts[i][1];});
    if(n<2){if(trail){map.removeLayer(trail);trail=null;}}
    else{if(!trail){trail=L.polyline([],{color:'${colors.accent}',weight:3,opacity:.8,lineCap:'round',lineJoin:'round',interactive:false}).addTo(map);trail.bringToBack();}
      if(extends_&&m.duration>0){var a=pts[n-2],z=pts[n-1],head=pts.slice(0,n-1),t0=0,d=m.duration*1000;
        var step=function(now){if(!t0)t0=now;var k=Math.min(1,(now-t0)/d);k=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
          trail.setLatLngs(head.concat([[a[0]+(z[0]-a[0])*k,a[1]+(z[1]-a[1])*k]]));if(k<1)grow=requestAnimationFrame(step);};
        grow=requestAnimationFrame(step);}
      else trail.setLatLngs(pts);}
    trailPts=pts;}
  if(m.type==='fit'){var b=L.latLngBounds(m.fit.points.map(function(p){return [p.lat,p.lng];}));
    map.flyToBounds(b,{padding:[48,48],maxZoom:m.fit.maxZoom,duration:m.fit.duration||1.4});}
  if(m.type==='user'){if(me){map.removeLayer(me);me=null;}
    if(m.point)me=L.circleMarker([m.point.lat,m.point.lng],{radius:7,color:'#fff',weight:2,fillColor:'#2F80ED',fillOpacity:1}).addTo(map);}
  if(m.type==='center'){map.setView([m.point.lat,m.point.lng],m.zoom||map.getZoom());}
};
// On web the frame is sandboxed, so the app can't call __receive and posts its commands
window.addEventListener('message',function(e){if(e.source===window.parent&&e.data&&typeof e.data.leafletCommand==='string')window.__receive(JSON.parse(e.data.leafletCommand));});
send({type:'ready'});
</script></body></html>`;
