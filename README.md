# WisteriaWilson.github.io

## Entry screen

Open `index.html` to preview the cinematic entry. Click the image or title,
or press Enter, to open the archive. The five quotes appear in order and stay visible.

The 13 selected film stills are stored in filename order as compressed WebP files in
`assets/entry-stills/`. The opening still is referenced by the preload and initial
image in `index.html` and should match the first item in `assets/entry-scenes.js`.
To adjust the sequence or crop alignment, edit the scene list:

```js
window.WISTERIA_SCENES = [
    { src: "assets/your-first-still.jpg", position: "50% 50%", label: "Memory 01" },
    { src: "assets/your-second-still.jpg", position: "50% 45%", label: "Memory 02" }
];
```

Paths are relative to `index.html`. Images fill the viewport with a cover crop;
`position` controls the focal point. Use reasonably compressed, high-resolution
landscape images. Scenes advance every 7 seconds with a 1.8-second dissolve.
The next image is preloaded; failed images are skipped without blanking the current
scene. The slideshow and quote reveal pause in hidden tabs. Reduced motion keeps
the initial scene still and shows all five quotes immediately.

The entry soundtrack is Tears In The Rain by Hans Zimmer and Benjamin Wallfisch.
Its local MP3 path is set by `window.WISTERIA_ENTRY_MUSIC` in `assets/entry-scenes.js`.
The page attempts playback unless the saved archive setting is muted. If autoplay
is blocked, use the play control in the lower-right corner.
