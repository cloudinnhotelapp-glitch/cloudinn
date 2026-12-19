// iPhone and iPad Safari zoom the page in, and scroll it sideways, whenever a text field with text smaller than 16px gets
// focus (owner report 2026-12-19 "on iphone scroll issue while clicking on text field"). This early script adds
// maximum-scale=1 to the viewport on iOS only: Safari then stops the automatic zoom on focus but still lets people pinch
// to zoom, so the smaller field text stays readable. Other systems (Android honours maximum-scale and would block pinch
// zoom) are left unchanged.
export const IOS_INPUT_ZOOM_SCRIPT = `(function(){try{var n=navigator,ios=/iP(hone|od|ad)/.test(n.userAgent)||(n.platform==='MacIntel'&&n.maxTouchPoints>1);if(!ios)return;
function fix(add){var ms=document.querySelectorAll('meta[name=viewport]');if(!ms.length&&add){var m=document.createElement('meta');m.name='viewport';m.content='width=device-width, initial-scale=1';document.head.appendChild(m);ms=[m];}for(var i=0;i<ms.length;i++)if(!/maximum-scale/.test(ms[i].content))ms[i].content+=', maximum-scale=1';}
fix(false);document.addEventListener('DOMContentLoaded',function(){fix(true)});}catch(e){}})();`;
