// A small hand-drawn line system; paths use a 24 x 24 grid.
const paths={
  leaf:'M20 4C9 3.5 3 7.7 4.9 15.3c1.2 4.2 7.1 5.1 10.7 1.8C19 14.1 17 9.1 20 4ZM3 21 14.9 9.1m-5 5V9.9M10.2 14h4.5',
  clay:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0ZM11 2.55C18 8 17 17 9 21M12 3C7 8 7 17 12 21',
  density:'M3 7 12 2l9 5-9 5Zm0 5 9 5 9-5M3 17l9 5 9-5',
  network:'M6.6 6.4l5 4.7m2.7-.6 3.2-2.7m-3.8 6 2.7 4.9m-5.9-5.2-4 3.2M7 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm14 1a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM7 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm13 2a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-5-8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  cut:'M9.5 3.2a9.2 9.2 0 0 0 0 17.6zm5 0a9.2 9.2 0 0 1 0 17.6zM14.5 9l3.7-3.8m-3.7 8.6 6-6m-6 10.9 6.8-7',
  flight:'M12 2c-1.4 6.2-6 9.7-10 13l7.6-.8L12 21l2.4-6.8L22 15C18 11.7 13.4 8.2 12 2zm0 6v5',
  eye:'M1.8 12c1.2-2.2 5-7 10.2-7s9 4.8 10.2 7C21 14.2 17.2 19 12 19S3 14.2 1.8 12Zm13.3 0a3.1 3.1 0 1 1-6.2 0 3.1 3.1 0 0 1 6.2 0Z',
  hide:'M3 3l18 18M5.5 6C4 7 2.6 9 1 12c3 5 8 9 15 6M9 5c5-2 11 .7 14 7l-3 4',
  tune:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M11 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm6 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-6 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  chart:'M2.5 13h4l3-8 4.3 14 3.2-9 1.5 3h3',
  home:'M3 9V5a2 2 0 0 1 2-2h4m6 0h4a2 2 0 0 1 2 2v4m0 6v4a2 2 0 0 1-2 2h-4m-6 0H5a2 2 0 0 1-2-2v-4m12.5-3a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
  more:'M4 12h16m-8-8v16',
  less:'M4 12h16',
  turn:'M13 16c5-.3 9-2 9-4 0-2.2-4.5-4-10-4S2 9.8 2 12c0 1.7 2.7 3.2 6.4 3.8M6 13l3 3-3 2.8',
  play:'M8 4l12 8-12 8z',
  pause:'M9 5v14m6-14v14',
  dice:'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10M7 12v.7m10 1.3v.7M12 7h.1',
  tool:'M15 3c2 1 4.4 3.4 6 6l-3.4 2.6L12.5 6 15 3ZM13 8l3 3L7 21H3v-4L13 8Z',
  undo:'M9 4 3 10l6 6M3 10h10a7 7 0 0 1 7 7v2',
  bore:'M4 3h16v18H4Zm5 5 3-2 3 2v5l-3 4-3-4ZM4 6h2m-2 5h2m-2 6h2m12-10h2m-2 5h2m-2 6h2',
  close:'M5.5 5.5l13 13m0-13-13 13',
  scale:'m2 16 14-14 6 6L8 22ZM7 11l2 2m1-5 3 3m0-6 2 2M4 14l3 3',
  drag:'M12 2v20M2 12h20m-13-7 3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14 0 3-3-3-3',
  info:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0ZM12 11v5m0-9v.5',
  download:'M12 3v13m-4-4 4 4 4-4M4 16v4h16v-4',
  target:'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM12 2v6m0 8v6M2 12h6m8 0h6',
  orbit:'M21 6c3 4-13 16-18 12S16 1 21 6ZM5 14A7 7 0 0 1 15 5m4 5a7 7 0 0 1-10 9'
};
export const icon=key=>'<svg class="line" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+paths[key]+'"/></svg>';
export const mountIcons=root=>{for(const el of root.querySelectorAll('[data-icon]'))el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon));};

