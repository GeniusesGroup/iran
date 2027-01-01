function tag(id) {
  const x = el('span', null, 'tag');
  x.dataset.ref = id;
  x.contentEditable = 'false';
  return x;
}
function plainBody(s) {
  box.replaceChildren();
  if (s === scaffold) {
    const [first,...rest] = s.split('\n');
    const head = el('div',first);
    head.style.textAlign = 'center';
    box.append(head,rest.join('\n'));
    return;
  }
  for (const part of s.split(/(\[\[[-\w]{1,70}\]\])/g))
    box.append(/^\[\[[-\w]{1,70}\]\]$/.test(part) ? tag(part.slice(2, -2)) : part);
}
$('resetBody').onclick = () => {
  if (templateText().trim() && !confirm('متن، قالب‌بندی و ارجاع‌های داخل شرح با الگوی اولیه جایگزین شوند؟')) return;
  range = null;
  plainBody(scaffold);
  renumber(); changed(); box.focus();
};
// Rebuild markup from a small allowlist. Never insert case JSON as HTML.
function safeRich(root) {
  const frag = document.createDocumentFragment();
  function copy(node, parent) {
    if (node.nodeType === 3) {
      parent.append(node.data);
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.dataset.ref) {
      let t = tag(node.dataset.ref);
      t.textContent = node.textContent;
      parent.append(t);
      return;
    }
    const n = el(
      [
        'DIV',
        'P',
        'BR',
        'STRONG',
        'B',
        'I',
        'EM',
        'U',
        'SPAN',
        'FONT',
        'S',
        'SUB',
        'SUP',
        'OL',
        'UL',
        'LI',
        'BLOCKQUOTE',
      ].includes(node.tagName)
        ? node.tagName
        : 'span',
    );
    if (n.tagName === 'FONT' && /^[1-7]$/.test(node.size)) n.size = node.size;
    for (const k of [
      'textAlign',
      'fontWeight',
      'fontStyle',
      'fontSize',
      'textDecorationLine',
      'direction',
    ])
      if (node.style[k] && !node.style[k].includes('var(')) n.style[k] = node.style[k];
    if (['ltr', 'rtl'].includes(node.dir)) n.dir = node.dir;
    parent.append(n);
    for (const c of node.childNodes) copy(c, n);
  }
  for (const c of root.childNodes) copy(c, frag);
  return frag;
}
function templateText() {
  const tmp = el('div', null, 'prose');
  tmp.style.cssText = 'position:fixed;top:0;left:-10000px;width:700px;opacity:0';
  tmp.append(safeRich(box));
  for (let t of tmp.querySelectorAll('.tag')) t.textContent = '[[' + t.dataset.ref + ']]';
  document.body.append(tmp);
  let s = tmp.innerText;
  tmp.remove();
  return s;
}
function renumber() {
  for (let t of box.querySelectorAll('.tag')) {
    let n = numbers.get(t.dataset.ref);
    t.textContent = n ? 'ردیف ' + fa(n) : '[ارجاع حذف یا غیرفعال شده]';
    t.classList.toggle('missing', !n);
  }
  countChars();
}
function countChars() {
  $('chars').textContent = fa(box.innerText.length) + ' نویسه';
}
function validRefs() {
  if (box.querySelector('.missing')) {
    say('پیش از ادامه، ارجاع قرمز را اصلاح یا دلیل را فعال کنید.', true);
    return false;
  }
  return true;
}
function selectRange() {
  const s = getSelection();
  if (!range || !box.contains(range.commonAncestorContainer)) {
    range = document.createRange();
    range.selectNodeContents(box);
    range.collapse(false);
  }
  box.focus();
  s.removeAllRanges();
  s.addRange(range);
  return range;
}
document.addEventListener('selectionchange', () => {
  let s = getSelection();
  if (s.rangeCount && box.contains(s.getRangeAt(0).commonAncestorContainer))
    range = s.getRangeAt(0).cloneRange();
});
ref.onchange = () => {
  if (!ref.value) return;
  let t = tag(ref.value);
  ref.selectedIndex = 0;
  let r = selectRange();
  r.deleteContents();
  r.insertNode(t);
  r.setStartAfter(t);
  r.collapse(true);
  renumber();
  selectRange();
  changed();
};
for (let b of $('toolbar').querySelectorAll('button')) {
  b.onmousedown = (e) => e.preventDefault();
  b.onclick = () => {
    let r = selectRange(),
      cmd = b.dataset.cmd,
      value = null;
    if (!cmd) {
      if (r.collapsed) {
        say('بخشی از متن را انتخاب کنید.');
        return;
      }
      cmd = 'fontSize';
      let size = Number(document.queryCommandValue('fontSize')) || 3;
      value = String(Math.max(1, Math.min(7, size + (b.id === 'bigger' ? 1 : -1))));
    }
    document.execCommand(cmd, false, value);
    changed();
    renumber();
  };
}
box.onpaste = (e) => {
  e.preventDefault();
  document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
};
box.ondrop = (e) => e.preventDefault();
box.oninput = () => {
  countChars();
  changed();
};
// Offer both formats in one copy operation. The fallback also works for local files
// where the asynchronous clipboard API is unavailable or permission was denied.
async function copyContent(text, html) {
  const formats = {'text/plain': text};
  if (html) formats['text/html'] = html;
  try {
    if (!html) await navigator.clipboard.writeText(text);
    else {
      const items = Object.fromEntries(Object.entries(formats).map(([type, value]) =>
        [type, new Blob([value], {type})]));
      await navigator.clipboard.write([new ClipboardItem(items)]);
    }
    return true;
  } catch {
    let copied = false;
    function transfer(event) {
      if (!event.clipboardData) return;
      event.preventDefault();
      for (const [type, value] of Object.entries(formats)) event.clipboardData.setData(type,value);
      copied = true;
    }
    document.addEventListener('copy',transfer);
    try { return document.execCommand('copy') && copied; }
    catch { return false; }
    finally { document.removeEventListener('copy',transfer); }
  }
}
async function copyBody() {
  if (!validRefs()) return;
  const source = view ? $('snapshot').querySelector('.prose') : box;
  const text = source.innerText;
  if (!text.trim()) return say('شرح را وارد کنید.');
  const rich = el('div');
  rich.dir = 'rtl';
  rich.lang = 'fa';
  rich.style.cssText = 'white-space:pre-wrap;line-height:2.1;font-size:16px;text-align:right';
  rich.append(safeRich(source));
  for (const t of rich.querySelectorAll('.tag')) t.replaceWith(t.textContent);
  if (await copyContent(text, rich.outerHTML)) say('شرح کپی شد.');
  else {
    getSelection().selectAllChildren(source);
    say('شرح انتخاب شد؛ Ctrl+C بزنید.');
  }
}
$('copy').onclick = copyBody;
