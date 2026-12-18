// Some browser form-filling extensions (and Edge's own autofill) stamp marker attributes such as "fdprocessedid" on
// inputs and buttons before React has loaded. React then sees HTML that differs from what the server sent and reports a
// hydration error that has nothing to do with CloudMyHotel. This early script removes those markers while the page loads,
// and stops watching once the page has finished loading, so the extension keeps working afterwards.
const MARKERS = ['fdprocessedid'];

export const EXTENSION_ATTRIBUTE_SCRIPT = `(function(){try{var m=${JSON.stringify(MARKERS)};var s=m.map(function(a){return '['+a+']'}).join(',');
function clean(n){if(!n||n.nodeType!==1)return;for(var i=0;i<m.length;i++)if(n.hasAttribute(m[i]))n.removeAttribute(m[i]);if(n.querySelectorAll){var l=n.querySelectorAll(s);for(var j=0;j<l.length;j++)for(var k=0;k<m.length;k++)l[j].removeAttribute(m[k]);}}
var o=new MutationObserver(function(r){for(var i=0;i<r.length;i++){if(r[i].type==='attributes')clean(r[i].target);else for(var j=0;j<r[i].addedNodes.length;j++)clean(r[i].addedNodes[j]);}});
o.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:m});
window.addEventListener('load',function(){setTimeout(function(){o.disconnect()},1000)});}catch(e){}})();`;
