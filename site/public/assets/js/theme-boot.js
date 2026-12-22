/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The saved light / dark theme before the first paint, for pages without the inline boot script of index.html (the site CSP
   allows only that script's hash inline, so a page with a different inline script ran none of it: 404.html). */
try { var t = localStorage.getItem('megulit-theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) { /* private mode */ }
