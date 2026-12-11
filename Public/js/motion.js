(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const targets = [
    '.home-hero-copy', '.home-preview-wrap', '.home-section-intro', '.home-feature',
    '.home-workflow-grid article', '.home-bottom-cta', '.home-event-search', '.home-spotlight-event',
    '.discovery-grid .discovery-card', '.feature-hero', '.feature-card', '.content-bottom-cta',
    '.help-hero', '.help-step-list article', '.help-faq', '.discover-organizer-cta',
    '.auth-wrapper > .card', '.auth-privacy-note', '.signup-value-row span',
    '.main-content > .container > .card', '.main-content .section-header', '.main-content .empty-state',
    '.dashboard-header', '.dashboard-journey', '.dashboard-insight', '.stat-card',
    '.stack-lg > .card', '.page-intro', '.event-content-note', '.capacity-note',
    '.builder-grid > .stack-lg', '.builder-grid > .card', '.manage-guide', '.event-setup-flow',
    '.event-setup-step', '.participant-toolbar', '.participant-table-wrap',
    '.admin-header', '.admin-guidance', '.admin-stats > .card', '.admin-table-section',
    '.admin-login-note', '.admin-login-card', '.confirmation-card', '.confirmation-next', '.status-page-card',
    '.visitor-ready', '.lp-hero-modern-text', '.lp-hero-modern-media', '.lp-section-card', '.lp-ticket-card', '.lp-register-box',
  ].join(',');
  const elements = Array.from(document.querySelectorAll(targets));

  if (!reduceMotion && elements.length) {
    elements.forEach((element, index) => {
      element.classList.add('motion-reveal');
      element.style.setProperty('--motion-delay', `${Math.min(index % 5, 4) * 55}ms`);
    });
    document.documentElement.classList.add('motion-ready');

    if (!('IntersectionObserver' in window)) {
      elements.forEach((element) => element.classList.add('motion-visible'));
    } else {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('motion-visible');
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -32px 0px' });

      elements.forEach((element) => observer.observe(element));
    }
  }

  document.querySelectorAll('form:not([data-no-loading])').forEach((form) => {
    form.addEventListener('submit', (event) => {
      if (event.defaultPrevented || form.dataset.loading === 'true') return;
      const button = event.submitter || form.querySelector('button[type="submit"], input[type="submit"]');
      if (!button || button.disabled) return;

      const label = button.tagName === 'INPUT' ? button.value : button.textContent.trim();
      button.dataset.originalLabel = label;
      button.dataset.loadingLabel = button.dataset.loadingLabel || (form.getAttribute('role') === 'search' ? 'Searching…' : 'Working…');
      button.classList.add('is-loading');
      button.setAttribute('aria-label', button.dataset.loadingLabel);
      button.setAttribute('aria-busy', 'true');
      button.disabled = true;
      if (button.tagName === 'INPUT') button.value = button.dataset.loadingLabel;
      else button.textContent = button.dataset.loadingLabel;
      form.dataset.loading = 'true';
    });
  });

  const progress = document.createElement('div');
  progress.className = 'reading-progress';
  progress.setAttribute('role', 'progressbar');
  progress.setAttribute('aria-label', 'Page reading progress');
  progress.setAttribute('aria-valuemin', '0');
  progress.setAttribute('aria-valuemax', '100');
  progress.setAttribute('aria-valuenow', '0');
  document.body.append(progress);

  let scheduled = false;
  const updateProgress = () => {
    scheduled = false;
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const value = scrollable > 200 ? Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100)) : 0;
    progress.style.transform = `scaleX(${value / 100})`;
    progress.setAttribute('aria-valuenow', String(Math.round(value)));
    progress.classList.toggle('is-active', value > 0 && value < 100);
    progress.classList.toggle('is-complete', value >= 100);
  };
  window.addEventListener('scroll', () => {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(updateProgress);
  }, { passive: true });
  window.addEventListener('resize', updateProgress, { passive: true });
  updateProgress();
})();
