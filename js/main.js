/* Studio Zerboni — interazioni */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- Menu a tendina ---------------- */
  const body = document.body;
  const menuBtn = $('#menuBtn');
  const menuPanel = $('#menuPanel');
  const scrim = $('#menuScrim');

  const setMenu = (open) => {
    body.classList.toggle('menu-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    if (open) { menuPanel.hidden = false; scrim.hidden = false; }
    else {
      setTimeout(() => {
        if (!body.classList.contains('menu-open')) { menuPanel.hidden = true; scrim.hidden = true; }
      }, 600);
    }
  };
  menuBtn.addEventListener('click', () => setMenu(!body.classList.contains('menu-open')));
  scrim.addEventListener('click', () => setMenu(false));
  menuPanel.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

  /* ---------------- Topbar solida allo scroll ---------------- */
  const topbar = $('#topbar');
  const onScroll = () => topbar.classList.toggle('is-solid', scrollY > 40);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------------- Reveal dal basso verso l'alto ---------------- */
  const reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('in'));
  }

  $('#year').textContent = new Date().getFullYear();

})();
