// Erzeugt von tools/icons/build-registry.mjs aus libs/icons/svg und icons.json.
// Nicht von Hand bearbeiten: `npm run icons:build` schreibt die Datei neu.

/** Gemeinsames `<svg>`-Element aller Icons. */
export const ICON_SVG_OPEN =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';

/** Name → Formen im `<svg>` des eigenen Icon-Sets (Bauplan 8.1). */
export const ICON_SHAPES: Readonly<Record<string, string>> = {
  archive:
    '<rect x="2.5" y="3.5" width="19" height="5" rx="1"/><path d="M4.5 8.5V19a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8.5"/><path d="M10 12.5h4"/>',
  'arrow-down':
    '<path d="M12 4v16"/><path d="M5.5 13.5 12 20l6.5-6.5"/>',
  'arrow-down-narrow-wide':
    '<path d="M6 4.5v15"/><path d="M2.5 16 6 19.5 9.5 16"/><path d="M13 6h2"/><path d="M13 12h5"/><path d="M13 18h8"/>',
  'arrow-down-to-line':
    '<path d="M5 20.5h14"/><path d="M12 3.5V16"/><path d="M7 11.5l5 5 5-5"/>',
  'arrow-down-wide-narrow':
    '<path d="M6 4.5v15"/><path d="M2.5 16 6 19.5 9.5 16"/><path d="M13 6h8"/><path d="M13 12h5"/><path d="M13 18h2"/>',
  'arrow-left':
    '<path d="M20 12H4"/><path d="M10.5 5.5 4 12l6.5 6.5"/>',
  'arrow-right':
    '<path d="M4 12h16"/><path d="M13.5 5.5 20 12l-6.5 6.5"/>',
  'arrow-up':
    '<path d="M12 20V4"/><path d="M5.5 10.5 12 4l6.5 6.5"/>',
  'arrow-up-down':
    '<path d="M8 20V4"/><path d="M4 8l4-4 4 4"/><path d="M16 4v16"/><path d="M12 16l4 4 4-4"/>',
  'arrow-up-right':
    '<path d="M6 18 18 6"/><path d="M8 6h10v10"/>',
  'arrow-up-to-line':
    '<path d="M5 3.5h14"/><path d="M12 20.5V8"/><path d="M7 12.5l5-5 5 5"/>',
  bell:
    '<path d="M6 10.5a6 6 0 0 1 12 0c0 5 1.5 6.5 2.5 6.5h-17C4.5 17 6 15.5 6 10.5Z"/><path d="M10 20a2.3 2.3 0 0 0 4 0"/><path d="M12 2.5v2"/>',
  'bell-off':
    '<path d="M6 10.5a6 6 0 0 1 12 0c0 5 1.5 6.5 2.5 6.5h-17C4.5 17 6 15.5 6 10.5Z"/><path d="M10 20a2.3 2.3 0 0 0 4 0"/><path d="M12 2.5v2"/><path d="M3 3l18 18"/>',
  blocks:
    '<rect x="8" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
  bold:
    '<path d="M7 4h5.5a4 4 0 0 1 0 8H7Z"/><path d="M7 12h6.5a4 4 0 0 1 0 8H7Z"/>',
  'book-open':
    '<path d="M12 6.5C10 5 7.5 4.5 3 4.5v14c4.5 0 7 .5 9 2 2-1.5 4.5-2 9-2v-14c-4.5 0-7 .5-9 2Z"/><path d="M12 6.5v14"/>',
  bookmark:
    '<path d="M7 3.5h10A1.5 1.5 0 0 1 18.5 5v15.5L12 16.25 5.5 20.5V5A1.5 1.5 0 0 1 7 3.5z"/>',
  box:
    '<path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7Z"/><path d="M3.5 7 12 11.5 20.5 7"/><path d="M12 11.5v10"/>',
  brackets:
    '<path d="M8 3.5H5.5v17H8"/><path d="M16 3.5h2.5v17H16"/>',
  'bring-to-front':
    '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M10.5 7V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h3"/><path d="M13.5 17v3a1.5 1.5 0 0 0 1.5 1.5h5a1.5 1.5 0 0 0 1.5-1.5v-5a1.5 1.5 0 0 0-1.5-1.5h-3"/>',
  brush:
    '<path d="M20.5 3.5L11 13"/><path d="M10 12.5c-2.6-.4-4.4 1-4.9 3.6-.3 1.7-1 2.9-2.4 3.6 3.6 1.7 10.2 1 10.3-4.2Z"/>',
  bug:
    '<path d="M12 8a5 5 0 0 1 5 5v3a5 5 0 0 1-10 0v-3a5 5 0 0 1 5-5Z"/><path d="M9.5 8.5L7.5 4"/><path d="M14.5 8.5l2-4.5"/><path d="M7 14.5H3"/><path d="M17 14.5h4"/><path d="M7.8 19l-3.3 2.5"/><path d="M16.2 19l3.3 2.5"/><path d="M12 13v8"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3 10h18"/>',
  'calendar-check':
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3 10h18"/><path d="M9 15.5l2 2 4-4"/>',
  'calendar-clock':
    '<path d="M21 11.5V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6.5"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3 10h18"/><circle cx="16.5" cy="16.5" r="4.5"/><path d="M16.5 14.5v2l1.5 1"/>',
  'calendar-days':
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3 10h18"/><circle cx="8" cy="14" r="0.5"/><circle cx="12" cy="14" r="0.5"/><circle cx="16" cy="14" r="0.5"/><circle cx="8" cy="17.5" r="0.5"/><circle cx="12" cy="17.5" r="0.5"/><circle cx="16" cy="17.5" r="0.5"/>',
  'calendar-minus':
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3 10h18"/><path d="M9 15.5h6"/>',
  'calendar-plus':
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3 10h18"/><path d="M12 13v6"/><path d="M9 16h6"/>',
  'calendar-range':
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3 10h18"/><path d="M7 15.5h10"/><path d="M7 13.5v4"/><path d="M17 13.5v4"/>',
  'calendar-x':
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3 10h18"/><path d="M10 13.5l4 4"/><path d="M14 13.5l-4 4"/>',
  'chart-pie':
    '<circle cx="12" cy="12" r="9"/><path d="M12 3v9"/><path d="M12 12l7.4 5.1"/><path d="M12 12l-8.5 3"/>',
  check:
    '<path d="M4 12.5l5 5L20 6.5"/>',
  'check-check':
    '<path d="M2.5 12l4.5 4.5L15.5 8"/><path d="M12.5 15l1.5 1.5L21.5 9"/>',
  'chevron-down':
    '<path d="M5.5 9 12 15.5 18.5 9"/>',
  'chevron-left':
    '<path d="M15 5.5 8.5 12l6.5 6.5"/>',
  'chevron-right':
    '<path d="M9 5.5l6.5 6.5L9 18.5"/>',
  'chevron-up':
    '<path d="M5.5 15 12 8.5l6.5 6.5"/>',
  'chevrons-down':
    '<path d="M7 6.5l5 5 5-5"/><path d="M7 12.5l5 5 5-5"/>',
  'chevrons-down-up':
    '<path d="M7.5 4 12 8.5 16.5 4"/><path d="M7.5 20l4.5-4.5 4.5 4.5"/>',
  'chevrons-right':
    '<path d="M6.5 7l5 5-5 5"/><path d="M12.5 7l5 5-5 5"/>',
  'chevrons-up':
    '<path d="M7 11.5l5-5 5 5"/><path d="M7 17.5l5-5 5 5"/>',
  'chevrons-up-down':
    '<path d="M7.5 9 12 4.5 16.5 9"/><path d="M7.5 15l4.5 4.5 4.5-4.5"/>',
  circle:
    '<circle cx="12" cy="12" r="9"/>',
  'circle-arrow-up':
    '<circle cx="12" cy="12" r="9.5"/><path d="M12 16.5v-9"/><path d="M8 11.5l4-4 4 4"/>',
  'circle-check':
    '<circle cx="12" cy="12" r="9.5"/><path d="M8 12.5l2.7 2.7L16 9.5"/>',
  'circle-exclamation-point':
    '<circle cx="12" cy="12" r="9.5"/><path d="M12 7.5V13"/><circle cx="12" cy="16.25" r="0.5"/>',
  'circle-help':
    '<circle cx="12" cy="12" r="9.5"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.25c-.7.35-1.1.9-1.1 1.65v.6"/><circle cx="12" cy="17" r="0.5"/>',
  'circle-minus':
    '<circle cx="12" cy="12" r="9.5"/><path d="M8 12h8"/>',
  'circle-pause':
    '<circle cx="12" cy="12" r="9"/><path d="M10 9v6"/><path d="M14 9v6"/>',
  'circle-play':
    '<circle cx="12" cy="12" r="9"/><path d="M10 8.2v7.6l6-3.8Z"/>',
  'circle-plus':
    '<circle cx="12" cy="12" r="9.5"/><path d="M12 8v8"/><path d="M8 12h8"/>',
  'circle-x':
    '<circle cx="12" cy="12" r="9.5"/><path d="M9 9l6 6"/><path d="M15 9l-6 6"/>',
  clipboard:
    '<path d="M8.5 4.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-13a2 2 0 0 0-2-2h-1.5"/><rect x="8.5" y="2.5" width="7" height="4" rx="1"/>',
  'clipboard-check':
    '<path d="M8.5 4.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-13a2 2 0 0 0-2-2h-1.5"/><rect x="8.5" y="2.5" width="7" height="4" rx="1"/><path d="M9 14.5l2 2 4-4.5"/>',
  'clipboard-copy':
    '<path d="M8.5 4.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V17"/><path d="M19 10V6.5a2 2 0 0 0-2-2h-1.5"/><path d="M21 13.5h-9.5"/><path d="M14.5 10.5l-3 3 3 3"/><rect x="8.5" y="2.5" width="7" height="4" rx="1"/>',
  'clipboard-list':
    '<path d="M8.5 4.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-13a2 2 0 0 0-2-2h-1.5"/><rect x="8.5" y="2.5" width="7" height="4" rx="1"/><path d="M9 11h6"/><path d="M9 14.5h6"/><path d="M9 18h3.5"/>',
  'clipboard-paste':
    '<path d="M8.5 4.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-13a2 2 0 0 0-2-2h-1.5"/><rect x="8.5" y="2.5" width="7" height="4" rx="1"/><path d="M12 10v7.5"/><path d="M9 14.5l3 3 3-3"/>',
  'clipboard-type':
    '<path d="M8.5 4.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-13a2 2 0 0 0-2-2h-1.5"/><rect x="8.5" y="2.5" width="7" height="4" rx="1"/><path d="M9 11v-1h6v1"/><path d="M12 10v7.5"/><path d="M10.5 17.5h3"/>',
  clock:
    '<circle cx="12" cy="12" r="9"/><path d="M12 6.5V12h4"/>',
  code:
    '<path d="M8.5 6.5 3 12l5.5 5.5"/><path d="M15.5 6.5 21 12l-5.5 5.5"/>',
  'code-xml':
    '<path d="M7.5 7.5 3 12l4.5 4.5"/><path d="M16.5 7.5 21 12l-4.5 4.5"/><path d="M14 4.5l-4 15"/>',
  'columns-2':
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  copy:
    '<path d="M8 16H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2"/><rect x="8" y="8" width="12" height="12" rx="2"/>',
  'copy-plus':
    '<path d="M8 16H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2"/><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M14 11v6"/><path d="M11 14h6"/>',
  'corner-down-right':
    '<path d="M4 4v7a4 4 0 0 0 4 4h12"/><path d="M15 10l5 5-5 5"/>',
  crosshair:
    '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="0.5"/><path d="M12 2.5V6"/><path d="M12 18v3.5"/><path d="M2.5 12H6"/><path d="M18 12h3.5"/>',
  database:
    '<path d="M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0"/><path d="M4 6v12a8 3 0 0 0 16 0V6"/><path d="M4 12a8 3 0 0 0 16 0"/>',
  diff:
    '<path d="M12 4v10"/><path d="M7 9h10"/><path d="M7 19h10"/>',
  download:
    '<path d="M12 3v12"/><path d="M7.5 10.5 12 15l4.5-4.5"/><path d="M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
  ellipsis:
    '<circle cx="5.5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18.5" cy="12" r="1"/>',
  'ellipsis-vertical':
    '<circle cx="12" cy="5.5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="18.5" r="1"/>',
  eraser:
    '<path d="M7 20.5 3.6 17.1a1.5 1.5 0 0 1 0-2.1L14.4 4.2a1.5 1.5 0 0 1 2.1 0l3.3 3.3a1.5 1.5 0 0 1 0 2.1L8.9 20.5Z"/><path d="M8 10.4l6.1 6.1"/><path d="M10 20.5h10.5"/>',
  'external-link':
    '<path d="M11 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/><path d="M11 13 21 3"/><path d="M15 3h6v6"/>',
  eye:
    '<path d="M2.5 12C5 7.5 8.3 5.5 12 5.5s7 2 9.5 6.5c-2.5 4.5-5.8 6.5-9.5 6.5S5 16.5 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off':
    '<path d="M2.5 12C5 7.5 8.3 5.5 12 5.5s7 2 9.5 6.5c-2.5 4.5-5.8 6.5-9.5 6.5S5 16.5 2.5 12Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/>',
  file:
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/>',
  'file-clock':
    '<path d="M19 10V8l-6-6H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h3"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><circle cx="16" cy="16" r="5"/><path d="M16 13.5V16l1.8 1.2"/>',
  'file-code':
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><path d="M10 12.5 7.75 15 10 17.5"/><path d="M14 12.5l2.25 2.5-2.25 2.5"/>',
  'file-down':
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><path d="M12 11.5v7"/><path d="M9 15.5l3 3 3-3"/>',
  'file-markdown':
    '<path d="M5 11V4a2 2 0 0 1 2-2h6l6 6v12a2 2 0 0 1-2 2h-.5"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><path d="M3 21v-7l3 3.5 3-3.5v7"/><path d="M13 14v7"/><path d="M10.75 18.75 13 21l2.25-2.25"/>',
  'file-output':
    '<path d="M19 10.5V8l-6-6H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1.5"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><path d="M10 14.5h11"/><path d="M18 11.5l3 3-3 3"/>',
  'file-pdf':
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><rect x="8" y="11" width="8" height="4.5" rx="1"/><path d="M8 18.5h5"/>',
  'file-plus':
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><path d="M12 12v6"/><path d="M9 15h6"/>',
  'file-plus-corner':
    '<path d="M5 10.5V4a2 2 0 0 1 2-2h6l6 6v12a2 2 0 0 1-2 2h-6.5"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><path d="M6.5 13.5v7"/><path d="M3 17h7"/>',
  'file-presentation':
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><circle cx="12" cy="15.5" r="3.5"/><path d="M12 12v3.5h3.5"/>',
  'file-search':
    '<path d="M19 11V8l-6-6H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h3.5"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><circle cx="14.5" cy="15.5" r="3.5"/><path d="M17 18l3.5 3.5"/>',
  'file-spreadsheet':
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><rect x="8" y="11" width="8" height="8" rx="1"/><path d="M8 15h8"/><path d="M12 11v8"/>',
  'file-text':
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><path d="M9 13h6"/><path d="M9 17h6"/>',
  'file-type':
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><path d="M8.5 12h7"/><path d="M12 12v6.5"/>',
  'file-up':
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><path d="M12 18.5v-7"/><path d="M9 14.5l3-3 3 3"/>',
  'file-x':
    '<path d="M13 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M13 2v5a1 1 0 0 0 1 1h5"/><path d="M9.5 12.5l5 5"/><path d="M14.5 12.5l-5 5"/>',
  files:
    '<path d="M15 2.5h-5a2 2 0 0 0-2 2V16a2 2 0 0 0 2 2h8.5a2 2 0 0 0 2-2V8Z"/><path d="M15 2.5V7a1 1 0 0 0 1 1h4.5"/><path d="M4.5 7.5v12a2 2 0 0 0 2 2H15"/>',
  flag:
    '<path d="M5 3v18"/><path d="M5 4.5h14L15.5 9l3.5 4.5H5"/>',
  'fold-vertical':
    '<path d="M4 12h16"/><path d="M8 4l4 4 4-4"/><path d="M8 20l4-4 4 4"/>',
  folder:
    '<path d="M3 18V6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  'folder-input':
    '<path d="M3 9.5V6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1.5"/><path d="M2.5 13H11"/><path d="M8 10l3 3-3 3"/>',
  'folder-open':
    '<path d="M3 18V6a2 2 0 0 1 2-2h4l2 3h6a2 2 0 0 1 2 2v2"/><path d="M3 18l2.6-6.1A1.5 1.5 0 0 1 7 11h14a1 1 0 0 1 .9 1.4l-2.4 6.3A2 2 0 0 1 17.6 20H5a2 2 0 0 1-2-2"/>',
  'folder-plus':
    '<path d="M3 18V6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M12 11v5"/><path d="M9.5 13.5h5"/>',
  'folder-tree':
    '<path d="M4 3v12.5a2 2 0 0 0 2 2h3"/><path d="M4 7.5h5"/><path d="M11 10V5a1 1 0 0 1 1-1h2.5l1.5 2h4a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1Z"/><path d="M11 20v-5a1 1 0 0 1 1-1h2.5l1.5 2h4a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1Z"/>',
  footnote:
    '<path d="M3.5 6.5h11"/><circle cx="18" cy="5" r="0.5"/><path d="M3.5 11h17"/><path d="M3.5 15.5h5"/><circle cx="4" cy="19.5" r="0.5"/><path d="M7.5 19.5h13"/>',
  forward:
    '<path d="M14.5 4.5l6 6-6 6"/><path d="M20.5 10.5H10a6.5 6.5 0 0 0-6.5 6.5v2.5"/>',
  funnel:
    '<path d="M3 4.5h18l-7 8.5v6l-4 2v-8Z"/>',
  gauge:
    '<path d="M4 18.5a9.2 9.2 0 1 1 16 0"/><path d="M12 14l4.2-4.8"/><circle cx="12" cy="14" r="0.5"/>',
  'git-branch':
    '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M6 8.5v7"/><path d="M18 8.5a7 7 0 0 1-7 7H8.5"/>',
  'git-commit':
    '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v5.5"/><path d="M12 15.5V21"/>',
  'git-merge':
    '<circle cx="6" cy="5.5" r="2.5"/><circle cx="6" cy="18.5" r="2.5"/><circle cx="18" cy="14" r="2.5"/><path d="M6 8v8"/><path d="M6 8c.6 4 3.8 6 9.5 6"/>',
  'git-pull-request':
    '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5v7"/><path d="M18 15.5V9.5A3.5 3.5 0 0 0 14.5 6H12"/><path d="M14.5 3.5 12 6l2.5 2.5"/>',
  globe:
    '<circle cx="12" cy="12" r="9.5"/><path d="M12 2.5c-2.6 2.6-4 6-4 9.5s1.4 6.9 4 9.5c2.6-2.6 4-6 4-9.5s-1.4-6.9-4-9.5Z"/><path d="M2.5 12h19"/>',
  graph:
    '<circle cx="5.5" cy="6" r="2.5"/><circle cx="18" cy="5" r="2"/><circle cx="9.5" cy="17.5" r="2.5"/><circle cx="19.5" cy="19.5" r="1.5"/><path d="M9.49 5.68L14.51 5.28M6.81 9.78L8.19 13.72M16.03 7.89L11.75 14.19M13.42 18.28L16.56 18.91"/>',
  'graph-local':
    '<circle cx="12" cy="12.5" r="2.5"/><circle cx="12" cy="4" r="1.75"/><circle cx="19.36" cy="16.75" r="1.75"/><circle cx="4.64" cy="16.75" r="1.75"/><path d="M12 9L12 6.75M15.03 14.25L16.98 15.38M8.97 14.25L7.02 15.38"/>',
  'grid-3x3':
    '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  'grip-horizontal':
    '<circle cx="5" cy="9" r="1"/><circle cx="12" cy="9" r="1"/><circle cx="19" cy="9" r="1"/><circle cx="5" cy="15" r="1"/><circle cx="12" cy="15" r="1"/><circle cx="19" cy="15" r="1"/>',
  'grip-vertical':
    '<circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>',
  group:
    '<path d="M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4"/><rect x="7" y="7" width="6" height="6" rx="1"/><path d="M13 11h3a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-3"/>',
  'hand-heart':
    '<path d="M12 11L8 7a2.5 2.5 0 0 1 4-3 2.5 2.5 0 0 1 4 3Z"/><path d="M3 14h4l3.5 2H14a1.5 1.5 0 0 1 0 3h-3.5"/><path d="M15 17.5l4.3-2.2a1.4 1.4 0 0 1 1.3 2.5L14 21.5H8.5L3 19.5"/>',
  'hard-drive':
    '<path d="M3 14l2.5-8.2A2 2 0 0 1 7.4 4.4h9.2a2 2 0 0 1 1.9 1.4L21 14"/><rect x="3" y="14" width="18" height="6" rx="2"/><circle cx="7" cy="17" r="1"/><path d="M12 17h5"/>',
  hash:
    '<path d="M9.5 4 8 20"/><path d="M16 4l-1.5 16"/><path d="M4.5 9h15"/><path d="M4 15h15"/>',
  heading:
    '<path d="M6 4.5v15"/><path d="M18 4.5v15"/><path d="M6 12h12"/>',
  highlighter:
    '<path d="M14.5 4.5l5 5-8 8-5-5Z"/><path d="M6.5 12.5 4.5 18l1.5 1.5 5.5-2"/><path d="M14 20.5h6.5"/>',
  history:
    '<path d="M4 12a8 8 0 1 0 2.34-5.66"/><path d="M6.34 2.34v4h4"/><path d="M12 7.5V12l3 2"/>',
  house:
    '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 8.8V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.8"/><path d="M10 21v-5.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V21"/>',
  image:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="M3 17l5.5-5.5L15 18"/><path d="M13 16l2.5-2.5L21 19"/>',
  'image-plus':
    '<path d="M21 12v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8"/><circle cx="8.5" cy="9" r="1.5"/><path d="M3 17l5.5-5.5L15 18"/><path d="M13 16l2.5-2.5L21 19"/><path d="M18 2.5v7"/><path d="M14.5 6h7"/>',
  import:
    '<path d="M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/><path d="M5 3h3a4 4 0 0 1 4 4v8"/><path d="M8.5 11.5 12 15l3.5-3.5"/>',
  inbox:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 13h4.5a4.5 4.5 0 0 0 9 0H21"/>',
  info:
    '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.75" r="0.5"/>',
  italic:
    '<path d="M10 4h8"/><path d="M6 20h8"/><path d="M14 4l-4 16"/>',
  keyboard:
    '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 9.5h1"/><path d="M9.67 9.5h1"/><path d="M13.33 9.5h1"/><path d="M17 9.5h1"/><path d="M8 14.5h8"/>',
  layers:
    '<path d="M12 2.5 21 7.5l-9 5-9-5Z"/><path d="M3 12l9 5 9-5"/><path d="M3 16.5l9 5 9-5"/>',
  'layout-dashboard':
    '<rect x="3" y="3" width="8" height="11" rx="1.5"/><rect x="15" y="3" width="6" height="6" rx="1.5"/><rect x="15" y="13" width="6" height="8" rx="1.5"/><rect x="3" y="18" width="8" height="3" rx="1.5"/>',
  'layout-grid':
    '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
  'layout-template':
    '<rect x="3" y="3" width="18" height="7" rx="1.5"/><rect x="3" y="14" width="9" height="7" rx="1.5"/><rect x="16" y="14" width="5" height="7" rx="1.5"/>',
  link:
    '<path d="M8.76 19.76 13.26 15.26a3.2 3.2 0 0 0-4.52-4.52L4.24 15.24a3.2 3.2 0 0 0 4.52 4.52Z"/><path d="M15.26 13.26l4.5-4.5a3.2 3.2 0 0 0-4.52-4.52l-4.5 4.5a3.2 3.2 0 0 0 4.52 4.52Z"/>',
  'link-broken':
    '<path d="M9 7H7a5 5 0 0 0 0 10h2"/><path d="M15 7h2a5 5 0 0 1 0 10h-2"/><path d="M12 3v2.5"/><path d="M12 18.5V21"/>',
  'link-horizontal':
    '<path d="M9 7H7a5 5 0 0 0 0 10h2"/><path d="M15 7h2a5 5 0 0 1 0 10h-2"/><path d="M8 12h8"/>',
  list:
    '<circle cx="4.5" cy="6" r="0.5"/><circle cx="4.5" cy="12" r="0.5"/><circle cx="4.5" cy="18" r="0.5"/><path d="M9 6h11"/><path d="M9 12h11"/><path d="M9 18h11"/>',
  'list-checks':
    '<path d="M3 6.5 5 8.5l3.5-4"/><path d="M3 15.5 5 17.5l3.5-4"/><path d="M12 6.5h9"/><path d="M12 12h9"/><path d="M12 17.5h9"/>',
  'list-end':
    '<path d="M11 6h10"/><path d="M11 12h10"/><path d="M11 18h10"/><path d="M5.5 5v12.5"/><path d="M3 15l2.5 2.5L8 15"/>',
  'list-indent-decrease':
    '<path d="M3 5h18"/><path d="M11 10h10"/><path d="M11 14h10"/><path d="M3 19h18"/><path d="M6.5 9 3 12l3.5 3"/>',
  'list-indent-increase':
    '<path d="M3 5h18"/><path d="M11 10h10"/><path d="M11 14h10"/><path d="M3 19h18"/><path d="M3 9l3.5 3L3 15"/>',
  'list-ordered':
    '<path d="M4 5.5 6 3.5v7"/><path d="M3.5 15a2 2 0 0 1 4 0c0 1.5-4 3.5-4 5.5h4"/><path d="M11 7h10"/><path d="M11 17h10"/>',
  'list-plus':
    '<path d="M3 6h13"/><path d="M3 12h13"/><path d="M3 18h8"/><path d="M18 14.5v6"/><path d="M15 17.5h6"/>',
  'list-start':
    '<path d="M11 6h10"/><path d="M11 12h10"/><path d="M11 18h10"/><path d="M5.5 19V6.5"/><path d="M3 9l2.5-2.5L8 9"/>',
  'list-todo':
    '<path d="M3 6.5 5 8.5 9 4.5"/><path d="M13 6.5h8"/><path d="M13 17h8"/><rect x="3" y="14" width="6" height="6" rx="1.5"/>',
  'list-tree':
    '<circle cx="4.5" cy="5.5" r="0.5"/><path d="M8.5 5.5h12"/><circle cx="8.5" cy="12" r="0.5"/><path d="M12.5 12h8"/><circle cx="12.5" cy="18.5" r="0.5"/><path d="M16.5 18.5h4"/>',
  'loader-circle':
    '<path d="M21 12a9 9 0 1 1-9-9"/>',
  'log-in':
    '<path d="M13 3.5h5a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-5"/><path d="M3 12h11"/><path d="M10 8l4 4-4 4"/>',
  'map-pin':
    '<path d="M12 21.5s7-6 7-11.5a7 7 0 0 0-14 0c0 5.5 7 11.5 7 11.5Z"/><circle cx="12" cy="10" r="2.5"/>',
  maximize:
    '<path d="M14.5 3.5h6v6M20.5 3.5L14 10M9.5 20.5h-6v-6M3.5 20.5L10 14"/>',
  menu:
    '<path d="M4 6.5h16"/><path d="M4 12h16"/><path d="M4 17.5h16"/>',
  'message-square':
    '<path d="M21 15a2 2 0 0 1-2 2H8l-4.5 4V5a2 2 0 0 1 2-2H19a2 2 0 0 1 2 2Z"/>',
  'minimize-2':
    '<path d="M4 14h6v6"/><path d="M10 14l-6.5 6.5"/><path d="M20 10h-6V4"/><path d="M14 10l6.5-6.5"/>',
  minus:
    '<path d="M4.5 12h15"/>',
  move:
    '<path d="M12 2.5v19"/><path d="M2.5 12h19"/><path d="M9.5 5 12 2.5 14.5 5"/><path d="M9.5 19l2.5 2.5 2.5-2.5"/><path d="M5 9.5 2.5 12 5 14.5"/><path d="M19 9.5l2.5 2.5-2.5 2.5"/>',
  network:
    '<rect x="9" y="2.5" width="6" height="5" rx="1.5"/><rect x="2.5" y="16.5" width="6" height="5" rx="1.5"/><rect x="15.5" y="16.5" width="6" height="5" rx="1.5"/><path d="M12 7.5V12"/><path d="M5.5 16.5V14a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v2.5"/>',
  package:
    '<path d="M4 9h16v11H4Z"/><path d="M4 9l2.5-5h11L20 9"/><path d="M12 4v5"/><path d="M9 13h6"/>',
  paintbrush:
    '<path d="M20.5 3.5 15.1 8.9"/><path d="M15.56 11.56L12.44 8.44L9.94 10.94L13.06 14.06Z"/><path d="M9.94 10.94Q5.5 14 3.5 20.5Q10 19 13.06 14.06"/>',
  palette:
    '<path d="M12 3a9 9 0 0 0 0 18c1.4 0 2.2-1 2.2-2.2 0-1.4-1-2-1-3.3 0-1.2 1-2 2.2-2H18a3 3 0 0 0 3-3C21 6.5 17 3 12 3Z"/><circle cx="7.5" cy="11.5" r="0.75"/><circle cx="9.5" cy="7.5" r="0.75"/><circle cx="14.5" cy="7.5" r="0.75"/>',
  'panel-left':
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  'panel-right':
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  paperclip:
    '<path d="M20.33 10.35L13.9 18.01A5 5 0 0 1 6.24 11.58L11.38 5.46A3 3 0 0 1 15.98 9.31L11.16 15.06"/>',
  pause:
    '<rect x="5.5" y="4" width="4" height="16" rx="1"/><rect x="14.5" y="4" width="4" height="16" rx="1"/>',
  'pen-line':
    '<path d="M4 20.5l.9-3.9L15.5 6a2.1 2.1 0 0 1 3 3L7.9 19.6Z"/><path d="M12.5 20.5h8"/>',
  pencil:
    '<path d="M3 21l1.06-4.6L16.23 4.23a2.5 2.5 0 0 1 3.54 3.54L7.6 19.94Z"/><path d="M13.2 7.2l3.6 3.6"/>',
  pin:
    '<path d="M8.5 3h7"/><path d="M10 3v6.2L6.6 13.4a.7.7 0 0 0 .6 1.1h9.6a.7.7 0 0 0 .6-1.1L14 9.2V3"/><path d="M12 14.5V21"/>',
  'pin-off':
    '<path d="M8.5 3h7"/><path d="M10 3v6.2L6.6 13.4a.7.7 0 0 0 .6 1.1h9.6a.7.7 0 0 0 .6-1.1L14 9.2V3"/><path d="M12 14.5V21"/><path d="M3 3l18 18"/>',
  play:
    '<path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.4-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8Z"/>',
  plus:
    '<path d="M12 4.5v15"/><path d="M4.5 12h15"/>',
  puzzle:
    '<path d="M3 9a2 2 0 0 1 2-2h3.2a2.6 2.6 0 1 1 3.6 0H15a2 2 0 0 1 2 2v3.2a2.6 2.6 0 1 1 0 3.6V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  quote:
    '<path d="M8 6.5A4.5 4.5 0 0 0 3.5 11v5.5A1.5 1.5 0 0 0 5 18h3a1.5 1.5 0 0 0 1.5-1.5V14A1.5 1.5 0 0 0 8 12.5H3.5"/><path d="M18.5 6.5A4.5 4.5 0 0 0 14 11v5.5a1.5 1.5 0 0 0 1.5 1.5h3a1.5 1.5 0 0 0 1.5-1.5V14a1.5 1.5 0 0 0-1.5-1.5H14"/>',
  'redo-2':
    '<path d="M15.5 4.5L20 9l-4.5 4.5M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  'refresh-cw':
    '<path d="M4 12a8 8 0 0 1 13.66-5.66"/><path d="M17.66 2.34v4h-4"/><path d="M20 12a8 8 0 0 1-13.66 5.66"/><path d="M10.34 17.66h-4v4"/>',
  repeat:
    '<path d="M17 2.5l3 3-3 3"/><path d="M3.5 11.5v-2a4 4 0 0 1 4-4H20"/><path d="M7 21.5l-3-3 3-3"/><path d="M20.5 12.5v2a4 4 0 0 1-4 4H4"/>',
  'right-triangle':
    '<path d="M8.5 6v12l8-6Z"/>',
  'rotate-ccw':
    '<path d="M4 12a8 8 0 1 0 2.34-5.66"/><path d="M6.34 2.34v4h4"/>',
  'rows-2':
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18"/>',
  save:
    '<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M8 3v5h7V3"/><path d="M7 21v-6h10v6"/>',
  scan:
    '<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/><circle cx="12" cy="12" r="3"/>',
  scissors:
    '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.35 7.86L20.5 17.5"/><path d="M8.35 16.14L20.5 6.5"/>',
  search:
    '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
  'send-to-back':
    '<rect x="2.5" y="2.5" width="8" height="8" rx="1.5"/><rect x="13.5" y="13.5" width="8" height="8" rx="1.5"/><path d="M10.5 7h5A1.5 1.5 0 0 1 17 8.5v5"/><path d="M13.5 17h-5A1.5 1.5 0 0 1 7 15.5v-5"/>',
  'separator-horizontal':
    '<path d="M3 12h18"/><path d="M12 9V3.5"/><path d="M9 6.5l3-3 3 3"/><path d="M12 15v5.5"/><path d="M9 17.5l3 3 3-3"/>',
  'separator-vertical':
    '<path d="M12 3v18"/><path d="M9 12H3.5"/><path d="M6.5 9l-3 3 3 3"/><path d="M15 12h5.5"/><path d="M17.5 9l3 3-3 3"/>',
  settings:
    '<path d="M9.98 5.4L10.15 2.48A9.7 9.7 0 0 1 13.85 2.48L14.02 5.4A6.9 6.9 0 0 1 16.71 6.95L19.32 5.64A9.7 9.7 0 0 1 21.17 8.84L18.72 10.45A6.9 6.9 0 0 1 18.72 13.55L21.17 15.16A9.7 9.7 0 0 1 19.32 18.36L16.71 17.05A6.9 6.9 0 0 1 14.02 18.6L13.85 21.52A9.7 9.7 0 0 1 10.15 21.52L9.98 18.6A6.9 6.9 0 0 1 7.29 17.05L4.68 18.36A9.7 9.7 0 0 1 2.83 15.16L5.28 13.55A6.9 6.9 0 0 1 5.28 10.45L2.83 8.84A9.7 9.7 0 0 1 4.68 5.64L7.29 6.95A6.9 6.9 0 0 1 9.98 5.4Z"/><circle cx="12" cy="12" r="2.5"/>',
  'settings-2':
    '<path d="M3 7h8.5"/><path d="M17.5 7H21"/><circle cx="14.5" cy="7" r="3"/><circle cx="9.5" cy="17" r="3"/><path d="M3 17h3.5"/><path d="M12.5 17H21"/>',
  shapes:
    '<circle cx="7" cy="7" r="4.5"/><rect x="13" y="2.5" width="8.5" height="8.5" rx="1.5"/><path d="M12 13.5 17 21.5H7Z"/>',
  sigma:
    '<path d="M17.5 7V4.5h-11l6 7.5-6 7.5h11V17"/>',
  'sliders-horizontal':
    '<path d="M3 6h9"/><path d="M16 6h5"/><path d="M14 4v4"/><path d="M3 12h3"/><path d="M10 12h11"/><path d="M8 10v4"/><path d="M3 18h11"/><path d="M18 18h3"/><path d="M16 16v4"/>',
  sparkles:
    '<path d="M10 4c.5 4.2 2.8 6.5 7 7-4.2.5-6.5 2.8-7 7-.5-4.2-2.8-6.5-7-7 4.2-.5 6.5-2.8 7-7Z"/><path d="M18 2.5v5"/><path d="M15.5 5h5"/><path d="M18.5 16.5v4"/><path d="M16.5 18.5h4"/>',
  square:
    '<rect x="4" y="4" width="16" height="16" rx="2.5"/>',
  'square-check':
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8 12.5 2.75 2.75L16.5 9"/>',
  'square-code':
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M10 9l-3 3 3 3"/><path d="M14 9l3 3-3 3"/>',
  'square-dashed':
    '<path d="M3.5 8V6.5a3 3 0 0 1 3-3H8"/><path d="M16 3.5h1.5a3 3 0 0 1 3 3V8"/><path d="M20.5 16v1.5a3 3 0 0 1-3 3H16"/><path d="M8 20.5H6.5a3 3 0 0 1-3-3V16"/><path d="M10.5 3.5h3"/><path d="M20.5 10.5v3"/><path d="M13.5 20.5h-3"/><path d="M3.5 13.5v-3"/>',
  'square-kanban':
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M8 8v8"/><path d="M12 8v4"/><path d="M16 8v6"/>',
  'square-pen':
    '<path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/><path d="M9 15l.71-3.53 7.88-7.88a2 2 0 0 1 2.82 2.82l-7.88 7.88Z"/>',
  'square-plus':
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M12 8v8"/><path d="M8 12h8"/>',
  'square-sigma':
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M15.5 8h-7l4 4-4 4h7"/>',
  'square-terminal':
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3"/><path d="M12.5 15h4.5"/>',
  'square-x':
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M9 9l6 6"/><path d="M15 9l-6 6"/>',
  star:
    '<path d="M12 3L14.59 9.04L21.13 9.63L16.18 13.96L17.64 20.37L12 17L6.36 20.37L7.82 13.96L2.87 9.63L9.41 9.04Z"/>',
  'sticky-note':
    '<path d="M5.5 3.5h13a2 2 0 0 1 2 2v9l-6 6h-9a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z"/><path d="M20.5 14.5h-4a2 2 0 0 0-2 2v4M8 9h8"/>',
  strikethrough:
    '<path d="M17.5 7.5C16.8 5.3 14.8 4 12 4 9 4 6.8 5.5 6.8 7.9c0 1.7 1 2.9 2.7 4.1"/><path d="M3.5 12h17"/><path d="M6.3 16c.6 2.5 2.7 4 5.8 4 3.2 0 5.4-1.6 5.4-4.1 0-.7-.1-1.3-.4-1.9"/>',
  table:
    '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M9.5 10v9"/>',
  'table-properties':
    '<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M9.5 4v16"/><path d="M2.5 9.3h19"/><path d="M2.5 14.7h19"/>',
  tag:
    '<path d="M3 4.5v6.3a2 2 0 0 0 .6 1.4l8.2 8.2a2 2 0 0 0 2.8 0l5.8-5.8a2 2 0 0 0 0-2.8L12.2 3.6a2 2 0 0 0-1.4-.6H4.5A1.5 1.5 0 0 0 3 4.5Z"/><circle cx="7.5" cy="7.5" r="1"/>',
  terminal:
    '<path d="M5 7.5 9.5 12 5 16.5"/><path d="M12 17h7"/>',
  'text-align-center':
    '<path d="M3 6h18"/><path d="M7 12h10"/><path d="M5 18h14"/>',
  'text-align-end':
    '<path d="M3 6h18"/><path d="M9 12h12"/><path d="M6 18h15"/>',
  'text-align-start':
    '<path d="M3 6h18"/><path d="M3 12h12"/><path d="M3 18h15"/>',
  'text-cursor':
    '<path d="M12 4v16"/><path d="M9 4h6"/><path d="M9 20h6"/>',
  'text-cursor-input':
    '<path d="M12 7H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h7"/><path d="M19.5 7a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5"/><path d="M16 4.5v15"/><path d="M14 4.5h4"/><path d="M14 19.5h4"/>',
  'text-wrap':
    '<path d="M3 6h18"/><path d="M3 12h14.5a3 3 0 0 1 0 6H13"/><path d="M15 16l-2 2 2 2"/><path d="M3 18h6"/>',
  timer:
    '<circle cx="12" cy="14" r="7.5"/><path d="M9.5 2.5h5"/><path d="M12 2.5v4"/><path d="M12 10v4l2.5 2"/>',
  trash:
    '<path d="M3.5 6h17"/><path d="M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6"/><path d="M5.5 6l1.1 14.2a2 2 0 0 0 2 1.8h6.8a2 2 0 0 0 2-1.8L18.5 6"/>',
  'trash-2':
    '<path d="M3.5 6h17"/><path d="M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6"/><path d="M5.5 6l1.1 14.2a2 2 0 0 0 2 1.8h6.8a2 2 0 0 0 2-1.8L18.5 6"/><path d="M10 10.5v7"/><path d="M14 10.5v7"/>',
  'triangle-alert':
    '<path d="M10.3 4 3 17a2 2 0 0 0 1.7 3h14.6a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4.5"/><circle cx="12" cy="16.75" r="0.5"/>',
  type:
    '<path d="M5 7V4.5h14V7"/><path d="M12 4.5v15"/><path d="M9.5 19.5h5"/>',
  'undo-2':
    '<path d="M8.5 4.5L4 9l4.5 4.5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  'unfold-vertical':
    '<path d="M4 12h16"/><path d="M8 7.5l4-4 4 4"/><path d="M8 16.5l4 4 4-4"/>',
  upload:
    '<path d="M12 15V3"/><path d="M7.5 7.5 12 3l4.5 4.5"/><path d="M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
  vault:
    '<rect x="3" y="3" width="18" height="16" rx="2"/><circle cx="12" cy="11" r="4"/><path d="M12 11l2.5-2.5"/><path d="M7 19v2"/><path d="M17 19v2"/>',
  workflow:
    '<rect x="3" y="3" width="8" height="7" rx="1.5"/><rect x="13" y="14" width="8" height="7" rx="1.5"/><path d="M7 10v7.5h6"/>',
  wrench:
    '<path d="M17.95 7.55L20.87 6.88A5 5 0 0 1 13.93 12.55L6.84 19.64A1.75 1.75 0 0 1 4.36 17.16L11.45 10.07A5 5 0 0 1 17.12 3.13L16.45 6.05"/>',
  x:
    '<path d="M5.5 5.5l13 13"/><path d="M18.5 5.5l-13 13"/>',
  zap:
    '<path d="M13.5 2.5 4.5 13.5h7l-1 8 9-11h-7Z"/>',
  'zoom-in':
    '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6"/>',
  'zoom-out':
    '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M7.5 10.5h6"/>',
};

/** Weitere Namen, unter denen Plugins dasselbe Icon anfragen (Alias → Name). */
export const ICON_ALIASES: Readonly<Record<string, string>> = {
  'alert-circle': 'circle-exclamation-point',
  'alert-triangle': 'triangle-alert',
  'align-center': 'text-align-center',
  'align-left': 'text-align-start',
  'align-right': 'text-align-end',
  'arrow-up-circle': 'circle-arrow-up',
  'bold-glyph': 'bold',
  'box-select': 'square-dashed',
  'bracket-glyph': 'brackets',
  'bullet-list-glyph': 'list',
  canvas: 'layout-dashboard',
  'check-circle': 'circle-check',
  'check-circle-2': 'circle-check',
  'check-square': 'square-check',
  'check-square-2': 'square-check',
  'checkbox-glyph': 'square-check',
  checkmark: 'check',
  'circle-alert': 'circle-exclamation-point',
  'code-2': 'code-xml',
  'code-glyph': 'code',
  'code-square': 'square-code',
  cog: 'settings',
  columns: 'columns-2',
  cross: 'x',
  'cross-in-box': 'square-x',
  document: 'file-text',
  documents: 'files',
  'down-chevron-glyph': 'chevron-down',
  edit: 'square-pen',
  'edit-3': 'pen-line',
  'file-chart-pie': 'file-presentation',
  'file-plus-2': 'file-plus-corner',
  filter: 'funnel',
  'folder-closed': 'folder',
  gear: 'settings',
  'go-to-file': 'file-output',
  grid: 'grid-3x3',
  'grid-3-x-3': 'grid-3x3',
  hashtag: 'hash',
  help: 'circle-help',
  'help-circle': 'circle-help',
  'highlight-glyph': 'highlighter',
  home: 'house',
  'image-file': 'image',
  indent: 'list-indent-increase',
  'indent-decrease': 'list-indent-decrease',
  'indent-increase': 'list-indent-increase',
  'italic-glyph': 'italic',
  'kanban-square': 'square-kanban',
  'layers-3': 'layers',
  'link-2': 'link-horizontal',
  'link-glyph': 'link',
  'loader-2': 'loader-circle',
  'minus-circle': 'circle-minus',
  'more-horizontal': 'ellipsis',
  'more-vertical': 'ellipsis-vertical',
  'note-glyph': 'file-text',
  'number-list-glyph': 'list-ordered',
  outdent: 'list-indent-decrease',
  'pause-circle': 'circle-pause',
  'pen-box': 'square-pen',
  'pen-square': 'square-pen',
  'play-circle': 'circle-play',
  'plus-circle': 'circle-plus',
  'plus-square': 'square-plus',
  'plus-with-circle': 'circle-plus',
  'price-tag-glyph': 'tag',
  'quote-glyph': 'quote',
  redo: 'redo-2',
  'refresh-ccw': 'refresh-cw',
  reset: 'rotate-ccw',
  rows: 'rows-2',
  sidebar: 'panel-left',
  'sidebar-left': 'panel-left',
  'sidebar-right': 'panel-right',
  'sigma-square': 'square-sigma',
  'square-arrow-out-up-right': 'external-link',
  stars: 'sparkles',
  sync: 'refresh-cw',
  'terminal-square': 'square-terminal',
  text: 'text-align-start',
  undo: 'undo-2',
  'undo-glyph': 'undo-2',
  unlink: 'link-broken',
  'up-chevron-glyph': 'chevron-up',
  'wrap-text': 'text-wrap',
  'x-circle': 'circle-x',
  'x-square': 'square-x',
};
