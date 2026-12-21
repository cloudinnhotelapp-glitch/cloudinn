// Scrollbar of the open dropdown list, site wide: a thin green bar with no arrows, shown while the pointer is over the list
// (owner requests 2026-12-18 and 2026-12-21). A <style> in the root layout, because the CSS build rejects
// ::picker(select)::-webkit-scrollbar; browsers without the styleable select ignore it. The rest is in app/globals.css.
export const SELECT_SCROLLBAR_CSS = [
  'select::picker(select)::-webkit-scrollbar{width:12px}',
  'select::picker(select)::-webkit-scrollbar-track{background:transparent;margin-block:16px}',
  'select::picker(select)::-webkit-scrollbar-thumb{border:3px solid transparent;border-radius:999px;background:transparent content-box}',
  'select::picker(select):hover::-webkit-scrollbar-thumb{background-color:rgba(45,125,98,.45)}',
  'select::picker(select)::-webkit-scrollbar-button{display:none;height:0}',
].join('');
