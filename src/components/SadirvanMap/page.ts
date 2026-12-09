import type { MapPoint } from './types';

/** Leaflet with OpenStreetMap tiles, driven through window.__receive and answering through send() */
export const mapPage = (center: MapPoint, zoom: number, picking: boolean, colors: { primary: string; accent: string }) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>
html,body,#m{margin:0;height:100%;width:100%}
.pin{position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-30px 0 0 -11px;z-index:1000;pointer-events:none}
.pin:before{content:'';position:absolute;inset:0;background:${colors.accent};border:3px solid #fff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,.35)}
.pin:after{content:'';position:absolute;left:9px;top:30px;width:4px;height:4px;border-radius:2px;background:rgba(0,0,0,.4)}
</style>
</head><body><div id="m"></div>${picking ? '<div class="pin"></div>' : ''}
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
function send(m){var s=JSON.stringify(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else window.parent.postMessage({sadirvanMap:s},'*');}
var map=L.map('m',{zoomControl:false}).setView([${center.lat},${center.lng}],${zoom});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(map);
var layer=L.layerGroup().addTo(map),me=null;
map.on('moveend',function(){var c=map.getCenter();send({type:'move',lat:c.lat,lng:c.lng});});
window.__receive=function(m){
  if(m.type==='markers'){layer.clearLayers();m.markers.forEach(function(k){
    L.circleMarker([k.lat,k.lng],{radius:10,color:'#fff',weight:3,fillColor:'${colors.primary}',fillOpacity:1})
      .bindTooltip(k.label,{direction:'top',offset:[0,-8]}).on('click',function(){send({type:'marker',id:k.id});}).addTo(layer);});}
  if(m.type==='user'){if(me){map.removeLayer(me);me=null;}
    if(m.point)me=L.circleMarker([m.point.lat,m.point.lng],{radius:7,color:'#fff',weight:2,fillColor:'#2F80ED',fillOpacity:1}).addTo(map);}
  if(m.type==='center'){map.setView([m.point.lat,m.point.lng],m.zoom||map.getZoom());}
};
send({type:'ready'});
</script></body></html>`;
