/**
 * 游戏素材工坊 — 离线导出（预设尺寸 / 压缩 / ZIP）
 * 源自 Game-Asset-Kit v4，合并进 splitImage 项目。
 */
(function () {
  'use strict';

  const presets = [
    ['常用', 'share', '宣传 / 分享图', 510, 350, 0, ''],
    ['常用', 'loading', '玩法加载图', 640, 1400, 1, ''],
    ['常用', 'portrait', '竖版宣传图 9:16', 1080, 1920, 0, ''],
    ['TapTap 小游戏', 'mini-land', '横版宣传图 16:9', 1920, 1080, 2, '游戏名或 Logo 以外不要放文字。'],
    ['TapTap 小游戏', 'mini-square', '方形宣传图 1:1', 1440, 1440, 2, '游戏名或 Logo 以外不要放文字。'],
    ['TapTap 小游戏', 'mini-shot', '实机截图', 1280, 720, 2, '最小尺寸；请使用实机截图。', 'min'],
    ['TapTap 商店 / PC', 'store-land', '商店横版宣传图 16:9', 1920, 1080, 4, '平台允许同比例更大原图，默认仍按预设尺寸导出。', 'ratio'],
    ['TapTap 商店 / PC', 'store-square', '商店方形宣传图 1:1', 1440, 1440, 4, '平台允许更大方图，默认仍按预设尺寸导出。', 'ratio'],
    ['TapTap 商店 / PC', 'pc-cover', '电脑 / 主机封面', 460, 215, 3, '请保留游戏标题，不加额外宣传文字。'],
    ['TapTap 商店 / PC', 'pc-vertical', '竖版游戏封面', 600, 900, 3, '请保留游戏标题，不加额外宣传文字。'],
    ['TapTap 商店 / PC', 'library', '游戏库背景', 3840, 1240, 10, '使用无 Logo、无宣传文字的背景。'],
    ['TapTap 商店 / PC', 'icon', '直角应用图标', 512, 512, 0, '不要提前切圆角。'],
    ['自定义', 'custom', '自定义尺寸', 0, 0, 0, '可设置宽高和体积上限。']
  ].map(([group, id, label, w, h, mb, note, match]) => ({ group, id, label, w, h, mb, note, match }));

  const byId = Object.fromEntries(presets.map((p) => [p.id, p]));
  const $ = (id) => document.getElementById(id);
  const rows = [];
  let busy = false;
  let packing = false;
  let exportError = '';
  let sequence = 0;

  function options(node, chosen, inherit = false) {
    const automatic = new Option(
      inherit ? '跟随自动推荐 / 默认预设' : '自动按原图比例推荐',
      inherit ? '' : 'auto'
    );
    node.add(automatic);
    for (const group of new Set(presets.map((p) => p.group))) {
      const g = document.createElement('optgroup');
      g.label = group;
      node.append(g);
      presets
        .filter((p) => p.group === group)
        .forEach((p) => g.append(new Option(p.label + (p.w ? ' · ' + p.w + '×' + p.h : ''), p.id)));
    }
    node.value = chosen;
    return automatic;
  }

  const recOrder = [
    'mini-land',
    'mini-square',
    'portrait',
    'share',
    'loading',
    'library',
    'pc-cover',
    'pc-vertical',
    'icon',
    'mini-shot',
    'store-land',
    'store-square'
  ];

  function recommend(w, h) {
    const ratio = w / h;
    let best = null;
    let gap = Infinity;
    for (const id of recOrder) {
      const p = byId[id];
      const d = Math.abs(Math.log(ratio / (p.w / p.h)));
      const tie = Math.abs(d - gap) < 1e-9;
      const exact = w === p.w && h === p.h;
      const bestExact = best && w === best.w && h === best.h;
      if (d < gap - 1e-9 || (tie && exact && !bestExact)) {
        best = p;
        gap = d;
      }
    }
    return best;
  }

  function ratioText(w, h) {
    let a = w;
    let b = h;
    while (b) {
      [a, b] = [b, a % b];
    }
    return w / a + ':' + h / a;
  }

  function rowHint(r) {
    if (!r.rec) return;
    const p = r.rec;
    r.autoOption.textContent =
      $('ak-preset').value === 'auto' ? '自动：' + p.label + ' · ' + p.w + '×' + p.h : '跟随默认预设';
    r.recHint.textContent = '比例推荐：' + p.label + ' · ' + p.w + '×' + p.h;
  }

  function spec(id) {
    const p = byId[id || $('ak-preset').value];
    return p.id === 'custom'
      ? { ...p, w: +$('ak-width').value, h: +$('ak-height').value, mb: +$('ak-cap').value }
      : p;
  }

  function chosenHint() {
    const auto = $('ak-preset').value === 'auto';
    const p = auto ? null : spec('');
    $('ak-custom').hidden = p?.id !== 'custom' && !rows.some((row) => row.select.value === 'custom');
    $('ak-hint').textContent = auto
      ? '按原图宽高比选择裁掉最少的预设。遇到相同比例，优先匹配原尺寸，否则优先推荐宣传图。'
      : p.w +
        '×' +
        p.h +
        ' px · ' +
        (p.mb ? '≤ ' + p.mb + ' MB' : '未设体积上限') +
        (p.note ? ' · ' + p.note : '');
    for (const r of rows) rowHint(r);
  }

  function fmt(n) {
    return n >= 1e6 ? (n / 1e6).toFixed(2) + ' MB' : (n / 1e3).toFixed(1) + ' KB';
  }

  function status(r, t, kind = '') {
    r.status.textContent = t;
    r.status.className = 'ak-status ' + kind;
  }

  function update() {
    const passed = rows.filter((r) => r.result);
    $('ak-run').disabled = busy || !rows.some((r) => r.img);
    $('ak-get').disabled = busy || !passed.length;
    $('ak-exportBar').hidden = !passed.length || (busy && !packing);
    $('ak-exportCount').textContent = passed.length + ' 张已转换，可导出';
    $('ak-exportNote').textContent =
      exportError ||
      (passed.length > 1 ? '成功的图片会下载为一个 ZIP 压缩包。' : '将直接下载转换后的图片。');
    $('ak-get').textContent = packing ? '正在打包…' : '一键导出全部';
    $('ak-clear').disabled = busy || !rows.length;
    $('ak-pick').disabled = busy;
    $('ak-summary').textContent = busy
      ? '处理中…'
      : rows.length
        ? rows.length + ' 张图片 · ' + passed.length + ' 项可下载'
        : '等待导入';
  }

  function reset(r) {
    exportError = '';
    if (r.result) URL.revokeObjectURL(r.result.url);
    r.result = null;
    r.controls.replaceChildren();
    if (r.img) status(r, '待处理');
  }

  function el(tag, cls, label) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (label) e.textContent = label;
    return e;
  }

  async function add(files) {
    if (busy) return;
    for (const file of files) {
      const thumb = el('img', 'ak-thumb');
      thumb.alt = '';
      const outer = el('article', 'ak-row');
      const col = el('div');
      const title = el('div', 'ak-name', file.name);
      const meta = el('div', 'ak-muted', fmt(file.size));
      const st = el('div', 'ak-status', '读取中…');
      const controls = el('div', 'ak-row-actions');
      const selector = el('label', 'ak-muted', '用途');
      const select = el('select');
      select.setAttribute('aria-label', file.name + ' 的用途');
      const autoOption = options(select, '', true);
      const recHint = el('small', 'ak-muted');
      selector.append(select, recHint);
      col.append(title, meta, st, controls);
      outer.append(thumb, col, selector);
      $('ak-queue').append(outer);
      const r = {
        file,
        thumb,
        outer,
        meta,
        status: st,
        controls,
        select,
        autoOption,
        recHint,
        source: URL.createObjectURL(file),
        id: ++sequence,
        deleted: false
      };
      rows.push(r);
      const remove = el('button', '', '移除');
      remove.type = 'button';
      selector.append(remove);
      remove.onclick = () => {
        if (busy) return;
        r.deleted = true;
        reset(r);
        URL.revokeObjectURL(r.source);
        outer.remove();
        rows.splice(rows.indexOf(r), 1);
        chosenHint();
        update();
      };
      select.onchange = () => {
        reset(r);
        chosenHint();
        update();
      };
      thumb.onload = () => {
        if (r.deleted) return;
        r.img = thumb;
        r.w = thumb.naturalWidth;
        r.h = thumb.naturalHeight;
        r.rec = recommend(r.w, r.h);
        meta.textContent =
          r.w + '×' + r.h + ' px · ' + ratioText(r.w, r.h) + ' · ' + fmt(file.size);
        rowHint(r);
        status(r, '待处理');
        update();
      };
      thumb.onerror = () => {
        if (!r.deleted) status(r, '浏览器无法读取这张图片', 'bad');
      };
      thumb.src = r.source;
    }
    update();
  }

  function matches(r, p) {
    return p.match === 'min'
      ? r.w >= p.w && r.h >= p.h
      : p.match === 'ratio'
        ? r.w >= p.w && r.h >= p.h && r.w * p.h === r.h * p.w
        : r.w === p.w && r.h === p.h;
  }

  function clean(s) {
    return (
      s
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
        .trim()
        .replace(/\.+$/, '')
        .slice(0, 65) || 'image'
    );
  }

  function inputType(r) {
    return /png/i.test(r.file.type) || /\.png$/i.test(r.file.name)
      ? 'png'
      : /jpeg/i.test(r.file.type) || /\.jpe?g$/i.test(r.file.name)
        ? 'jpeg'
        : '';
  }

  const blobOf = (c, f, q) =>
    new Promise((res, rej) =>
      c.toBlob((b) => (b ? res(b) : rej(Error('浏览器无法编码图片'))), 'image/' + f, q)
    );

  const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
    return i;
  });

  function crc32(a) {
    let c = 0xffffffff;
    for (const b of a) c = (c >>> 8) ^ crcTable[(c ^ b) & 255];
    return (c ^ 0xffffffff) >>> 0;
  }

  const ascii = (s) => new TextEncoder().encode(s);

  function pngChunk(type, body) {
    const out = new Uint8Array(body.length + 12);
    const d = new DataView(out.buffer);
    d.setUint32(0, body.length);
    out.set(ascii(type), 4);
    out.set(body, 8);
    d.setUint32(body.length + 8, crc32(out.subarray(4, body.length + 8)));
    return out;
  }

  async function indexed(data, w, h, bits) {
    const levels = bits.map((b) => 1 << b);
    const total = levels.reduce((a, b) => a * b, 1);
    const alpha = new Uint8Array(total);
    const rgb = new Uint8Array(total * 3);
    for (let k = 0; k < total; k++) {
      let i = k;
      const v = levels.map((l) => {
        let x = i % l;
        i = Math.floor(i / l);
        return l === 1 ? 255 : Math.round((x * 255) / (l - 1));
      });
      rgb.set(v.slice(0, 3), k * 3);
      alpha[k] = v[3];
    }
    const raw = new Uint8Array((w + 1) * h);
    let i = 0;
    let j = 0;
    const lut = levels.map((l) => Uint8Array.from({ length: 256 }, (_, x) => Math.round((x * (l - 1)) / 255)));
    for (let y = 0; y < h; y++) {
      j++;
      for (let x = 0; x < w; x++, i += 4, j++) {
        const a = lut[3][data[i + 3]];
        if (levels[3] > 1 && !a) {
          raw[j] = 0;
          continue;
        }
        raw[j] =
          lut[0][data[i]] +
          levels[0] * (lut[1][data[i + 1]] + levels[1] * (lut[2][data[i + 2]] + levels[2] * a));
      }
    }
    const compressed = new Uint8Array(
      await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()
    );
    const ih = new Uint8Array(13);
    const d = new DataView(ih.buffer);
    d.setUint32(0, w);
    d.setUint32(4, h);
    ih[8] = 8;
    ih[9] = 3;
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ih), pngChunk('PLTE', rgb)];
    if (levels[3] > 1) parts.push(pngChunk('tRNS', alpha));
    parts.push(pngChunk('IDAT', compressed), pngChunk('IEND', new Uint8Array()));
    return new Blob(parts, { type: 'image/png' });
  }

  async function jpegWithin(c, limit) {
    let b = await blobOf(c, 'jpeg', 0.94);
    if (b.size <= limit) return b;
    let lo = 0.15;
    let hi = 0.94;
    let best = await blobOf(c, 'jpeg', lo);
    if (best.size > limit) return best;
    for (let i = 0; i < 8; i++) {
      const q = (lo + hi) / 2;
      const tryBlob = await blobOf(c, 'jpeg', q);
      if (tryBlob.size <= limit) {
        best = tryBlob;
        lo = q;
      } else hi = q;
    }
    return best;
  }

  async function convert(r, p, settings) {
    if (
      !Number.isInteger(p.w) ||
      !Number.isInteger(p.h) ||
      p.w < 1 ||
      p.h < 1 ||
      p.w > 8192 ||
      p.h > 8192 ||
      !Number.isFinite(p.mb) ||
      p.mb < 0 ||
      p.mb > 50 ||
      (p.id === 'custom' && p.mb < 0.05)
    )
      throw Error('尺寸或体积上限无效');
    const { fit, format } = settings;
    const limit = p.mb ? p.mb * 1e6 : Infinity;
    const exact = r.w === p.w && r.h === p.h;
    const keep = exact || (fit === 'check' && matches(r, p));
    const w = keep ? r.w : p.w;
    const h = keep ? r.h : p.h;
    const original = inputType(r);
    if (!keep && fit === 'check')
      throw Error('尺寸不符：目标 ' + p.w + '×' + p.h + ' px。可保留原图，或选择等比裁切 / 留边。');
    if (keep && original && (format === 'auto' || format === original) && r.file.size <= limit)
      return { blob: r.file, w, h, f: original, note: '原图符合规格，未重新编码' };
    if (w * h > 32000000) throw Error('图片像素过多，处理上限为 3200 万像素');
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    try {
      const scale = keep ? 1 : (fit === 'cover' ? Math.max : Math.min)(w / r.w, h / r.h);
      const sw = r.w * scale;
      const sh = r.h * scale;
      if (format === 'jpeg' || (format === 'auto' && original === 'jpeg')) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(r.img, (w - sw) / 2, (h - sh) / 2, sw, sh);
      const geometry = keep
        ? ''
        : r.w * h === r.h * w
          ? '已等比缩放'
          : fit === 'cover'
            ? '已等比缩放并居中裁切'
            : '已等比缩放并留边';
      let f = format === 'auto' ? original || 'png' : format;
      let note = '';
      let blob = f === 'jpeg' ? await jpegWithin(c, limit) : await blobOf(c, 'png');
      if (f === 'png' && blob.size > limit) {
        const data = ctx.getImageData(0, 0, w, h).data;
        let transparent = false;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] !== 255) {
            transparent = true;
            break;
          }
        }
        if (typeof CompressionStream !== 'undefined') {
          const sets = transparent
            ? [
                [2, 2, 2, 2],
                [2, 2, 1, 2],
                [1, 1, 1, 2]
              ]
            : [
                [3, 3, 2, 0],
                [2, 3, 2, 0],
                [2, 2, 2, 0]
              ];
          for (const bits of sets) {
            const q = await indexed(data, w, h, bits);
            if (q.size < blob.size) {
              blob = q;
              note = 'PNG 已做有损色彩量化';
            }
            if (blob.size <= limit) break;
          }
        }
        if (blob.size > limit && format === 'auto' && !transparent) {
          const jpg = await jpegWithin(c, limit);
          if (jpg.size < blob.size) {
            blob = jpg;
            f = 'jpeg';
            note = '为满足体积上限，已转为 JPG';
          }
        }
      }
      if (blob.size > limit)
        throw Error(
          '压缩后仍为 ' +
            fmt(blob.size) +
            '，超过 ' +
            p.mb +
            ' MB。' +
            (format === 'png' ? '可试自动格式或 JPG。' : '请换用更简洁的原图或调整上限。')
        );
      note = [geometry, note].filter(Boolean).join(' · ') || '已重新编码';
      return { blob, w, h, f, note };
    } finally {
      c.width = c.height = 1;
    }
  }

  function show(r, data, p, settings, used) {
    const game = settings.game.trim();
    const stem = clean(game || r.file.name.replace(/\.[^.]+$/, ''));
    const base =
      stem +
      '_' +
      p.label
        .split(' / ')[0]
        .replace(/[^\p{L}\p{N}-]+/gu, '-') +
      '_' +
      data.w +
      'x' +
      data.h;
    const ext = data.f === 'jpeg' ? 'jpg' : 'png';
    let name = base + '.' + ext;
    for (let i = 2; used.has(name); i++) name = base + '_' + i + '.' + ext;
    used.add(name);
    const url = URL.createObjectURL(data.blob);
    r.result = { name, url, blob: data.blob };
    status(r, data.w + '×' + data.h + ' · ' + fmt(data.blob.size) + ' · ' + data.note, 'ok');
    const dl = el('a', 'ak-button ready', '下载');
    dl.href = url;
    dl.download = name;
    const see = el('button', '', '预览');
    see.type = 'button';
    see.onclick = () => {
      $('ak-previewImage').src = url;
      $('ak-preview').showModal();
    };
    r.controls.append(dl, see);
  }

  async function zip(entries) {
    const pieces = [];
    const dir = [];
    let pos = 0;
    for (const e of entries) {
      const n = ascii(e.name);
      const data = new Uint8Array(await e.blob.arrayBuffer());
      const crc = crc32(data);
      const h = new Uint8Array(30 + n.length);
      const v = new DataView(h.buffer);
      v.setUint32(0, 0x04034b50, true);
      v.setUint16(4, 20, true);
      v.setUint16(6, 0x0800, true);
      v.setUint16(12, 33, true);
      v.setUint32(14, crc, true);
      v.setUint32(18, data.length, true);
      v.setUint32(22, data.length, true);
      v.setUint16(26, n.length, true);
      h.set(n, 30);
      const d = new Uint8Array(46 + n.length);
      const dv = new DataView(d.buffer);
      dv.setUint32(0, 0x02014b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 20, true);
      dv.setUint16(8, 0x0800, true);
      dv.setUint16(14, 33, true);
      dv.setUint32(16, crc, true);
      dv.setUint32(20, data.length, true);
      dv.setUint32(24, data.length, true);
      dv.setUint16(28, n.length, true);
      dv.setUint32(42, pos, true);
      d.set(n, 46);
      pieces.push(h, e.blob);
      dir.push(d);
      pos += h.length + data.length;
    }
    const end = new Uint8Array(22);
    const v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, entries.length, true);
    v.setUint16(10, entries.length, true);
    v.setUint32(
      12,
      dir.reduce((a, x) => a + x.length, 0),
      true
    );
    v.setUint32(16, pos, true);
    return new Blob([...pieces, ...dir, end], { type: 'application/zip' });
  }

  function initAssetKit() {
    if (!$('ak-preset')) return;

    options($('ak-preset'), 'auto');

    $('ak-pick').onclick = () => $('ak-files').click();
    $('ak-files').onchange = (e) => {
      add(e.target.files);
      e.target.value = '';
    };

    for (const n of ['dragover', 'drop']) {
      window.addEventListener(n, (e) => {
        if (Array.from(e.dataTransfer?.types || []).includes('Files')) e.preventDefault();
      });
    }
    $('ak-drop').ondragover = (e) => {
      e.preventDefault();
      if (!busy) $('ak-drop').classList.add('active');
    };
    $('ak-drop').ondragleave = () => $('ak-drop').classList.remove('active');
    $('ak-drop').ondrop = (e) => {
      e.preventDefault();
      $('ak-drop').classList.remove('active');
      add(e.dataTransfer.files);
    };

    $('ak-clear').onclick = () => {
      for (const r of rows) {
        r.deleted = true;
        reset(r);
        URL.revokeObjectURL(r.source);
      }
      rows.length = 0;
      $('ak-queue').replaceChildren();
      chosenHint();
      update();
    };

    for (const id of ['ak-preset', 'ak-fit', 'ak-format', 'ak-game', 'ak-width', 'ak-height', 'ak-cap']) {
      $(id).addEventListener('input', () => {
        for (const r of rows) reset(r);
        chosenHint();
        update();
      });
    }

    $('ak-run').onclick = async () => {
      if (busy) return;
      busy = true;
      for (const r of rows) if (r.img) reset(r);
      update();
      const settings = {
        fit: $('ak-fit').value,
        format: $('ak-format').value,
        game: $('ak-game').value
      };
      const picks = rows
        .filter((r) => r.img)
        .map((r) => [
          r,
          !r.select.value && $('ak-preset').value === 'auto' ? r.rec : spec(r.select.value)
        ]);
      const used = new Set();
      const inputs = document.querySelectorAll(
        '#panel-asset .ak-settings input, #panel-asset .ak-settings select, #panel-asset .ak-row select'
      );
      inputs.forEach((e) => (e.disabled = true));
      try {
        for (const [r, p] of picks) {
          status(r, '处理中…');
          try {
            const data = await convert(r, p, settings);
            show(r, data, p, settings, used);
          } catch (e) {
            status(r, e.message || '处理失败', 'bad');
          }
        }
      } finally {
        inputs.forEach((e) => (e.disabled = false));
        busy = false;
        update();
      }
    };

    $('ak-get').onclick = async () => {
      const items = rows.map((r) => r.result).filter(Boolean);
      if (!items.length) return;
      if (items.length === 1) {
        rows.find((r) => r.result).controls.querySelector('a').click();
        return;
      }
      if (busy) return;
      exportError = '';
      busy = true;
      packing = true;
      update();
      try {
        const out = URL.createObjectURL(await zip(items));
        const a = el('a');
        a.href = out;
        a.download = clean($('ak-game').value.trim() || 'Game-Assets') + '.zip';
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(out), 60000);
      } catch (e) {
        exportError = '打包失败，请用图片旁边的「下载」逐张保存。';
      } finally {
        packing = false;
        busy = false;
        update();
      }
    };

    chosenHint();
    update();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAssetKit);
  } else {
    initAssetKit();
  }
})();
