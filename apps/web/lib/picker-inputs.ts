// Date and time boxes (type date, time, datetime-local, month, week) open their picker only from the small calendar or
// clock icon by default. This early script makes a click anywhere in such a box open the picker too (owner request
// 2026-11-26: "need clickable full input not only icon … site wide"). It listens once on the document, so every date and
// time box on every page is covered, including ones added later. Disabled and read-only boxes are left alone, typing
// into the box still works, and browsers without showPicker() simply keep their usual behaviour.
const PICKER_TYPES = ['date', 'time', 'datetime-local', 'month', 'week'];

export const PICKER_INPUT_SCRIPT = `(function(){try{var t=${JSON.stringify(PICKER_TYPES)};
document.addEventListener('click',function(e){var i=e.target;if(!i||i.tagName!=='INPUT'||t.indexOf(i.type)<0||i.disabled||i.readOnly||typeof i.showPicker!=='function')return;try{i.showPicker()}catch(x){}},true);}catch(e){}})();`;
