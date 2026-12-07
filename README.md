splitImage
==========

本地图片工具合集：切割雪碧图 / 序列帧，以及按游戏发布规格导出宣传物料。

## 功能

### 图片切割（Split Image）

上传或拖拽图片，按行列或块尺寸切成碎片，支持命名模板批量下载。

### 游戏素材工坊（Asset Kit v4）

拖入多张图，按预设（分享图、加载图、TapTap 小游戏 / 商店 / PC 物料等）自动推荐用途，等比缩放或居中裁切后导出；多张可打成 ZIP。图片只在浏览器本机处理。

顶部可切换两个功能；打开 `#asset` 会直接进入素材工坊。

## 兼容性

依赖 HTML5 Drag And Drop、File API、Canvas 等，建议使用较新的 Chrome / Firefox / Edge。素材工坊的 PNG 有损量化还依赖 `CompressionStream`。

## Demo

Demo：[http://littleGauze.github.io/splitImage](http://littleGauze.github.io/splitImage)
